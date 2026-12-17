import React, { useCallback, useEffect, useRef, useState } from 'react';
import { forceLinting } from '@codemirror/lint';
import { zipSync, strToU8 } from 'fflate';
import {
  createEditor, setDoc, goToOffset, formatView, indentMoreView, indentLessView,
  toggleCommentView, openSearchView, setUnicodeDisplay as setEditorUnicodeDisplay, convertViewNotation,
} from './editor.js';
import { tlaLanguage, makeTlaCompletionSource, cfgCompletionSource, MODULE_NAMES } from './language/tla.js';
import { cfgLanguage } from './language/cfg.js';
import { localLint, lineColToOffset } from './analysis.js';
import { translateWorkspace, lintWorkspace, verify, evaluate, exportLatex } from './api.js';
import { COURSE, SAMPLES } from './samples.js';
import SymbolPalette from './learning/SymbolPalette.jsx';
import ReplCourseModal from './learning/ReplCourseModal.jsx';
import LanguageComparisonModal from './learning/LanguageComparisonModal.jsx';
import { analyzeWorkspace, wordAt, KIND_LABELS } from './symbols.js';
import { resolveBinding } from './scopes.js';
import { parseConfig, serializeConfig, validateConfig } from './configModel.js';
import { clearRuns, deleteRun, listRuns, saveRun } from './history.js';
import { computeSnapshotHash, diffFileNames, diffOptions, shortHash, validateRunBundle } from './runBundle.js';
import {
  DEFAULT_KEYBINDINGS, KEYBINDING_COMMANDS, formatKeySpec, matchesKey, normalizeKeybindings,
} from './keybindings.js';

// Storage keys are kept as "tlaplus-studio" so existing workspaces survive.
const LS_WS = 'tlaplus-studio.workspace.v2';
const LS_PREFS = 'tlaplus-studio.prefs';
const DEFAULT_CFG = 'SPECIFICATION Spec\n\nINVARIANT Invariant\n';

let seq = 0;
const newId = () => `f${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function moduleNameOf(text = '') {
  const m = /^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m.exec(text);
  return m ? m[1] : null;
}

function safeFileName(name, fallback = 'File') {
  let n = String(name || '').replace(/[^A-Za-z0-9_.-]/g, '_');
  if (!n) n = fallback;
  if (!/^[A-Za-z_]/.test(n)) n = `F_${n}`;
  if (!/\.(tla|cfg)$/i.test(n)) n += '.tla';
  return n;
}

function makeFile(name, content) {
  return { id: newId(), name, content };
}

function sampleWorkspace(key) {
  const s = SAMPLES[key] || SAMPLES.counter;
  const tla = makeFile(s.specName || 'Counter.tla', s.spec);
  const cfg = makeFile(s.cfgName || 'Counter.cfg', s.cfg);
  return { files: [tla, cfg], activeId: tla.id, mainId: tla.id, cfgId: cfg.id };
}

function sanitizeWorkspace(raw) {
  if (!raw || !Array.isArray(raw.files) || raw.files.length === 0) return sampleWorkspace('counter');
  const files = raw.files
    .filter((f) => f && typeof f.name === 'string' && typeof f.content === 'string')
    .map((f) => ({ id: f.id || newId(), name: safeFileName(f.name), content: f.content }));
  if (files.length === 0) return sampleWorkspace('counter');

  const seen = new Set();
  for (const f of files) {
    if (seen.has(f.id)) f.id = newId();
    seen.add(f.id);
  }
  const firstTla = files.find((f) => f.name.endsWith('.tla'));
  const firstCfg = files.find((f) => f.name.endsWith('.cfg'));
  const mainTla = files.find((f) => f.id === raw.mainId && f.name.endsWith('.tla'));
  const mainId = mainTla?.id || firstTla?.id || files[0].id;
  const cfgFile = files.find((f) => f.id === raw.cfgId && f.name.endsWith('.cfg'));
  const cfgId = cfgFile?.id || firstCfg?.id || null;
  const active = files.find((f) => f.id === raw.activeId);
  const activeId = active?.id || mainId;
  return { files, activeId, mainId, cfgId };
}

function loadWorkspace() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_WS) || 'null');
    if (raw) return sanitizeWorkspace(raw);
  } catch {
    // fall through
  }
  // Migrate a single-file workspace from the previous version.
  try {
    const legacySpec = localStorage.getItem('tlaplus-studio.spec');
    if (legacySpec) {
      const legacyCfg = localStorage.getItem('tlaplus-studio.cfg') || SAMPLES.counter.cfg;
      const mod = moduleNameOf(legacySpec) || 'Spec';
      const tla = makeFile(`${mod}.tla`, legacySpec);
      const cfg = makeFile(`${mod}.cfg`, legacyCfg);
      return { files: [tla, cfg], activeId: tla.id, mainId: tla.id, cfgId: cfg.id };
    }
  } catch {
    // ignore
  }
  return sampleWorkspace('counter');
}

function defaultPrefs() {
  return {
    sample: 'counter', workers: 2, timeoutSec: 60, memoryMb: 1024, diskMb: 1024,
    backend: 'tlc', apalacheLength: 10,
    mode: 'bfs', depth: 100, simulations: 100, dfidDepth: 4, seed: '',
    coverageMin: 0, maxSetSize: 0, checkDeadlock: true,
    continueOnViolation: false, diffTrace: false, dumpGraph: false, emacsMode: true,
    unicodeDisplay: false, unicodeAutoInput: false, symbolNotation: 'ascii',
    keybindings: { ...DEFAULT_KEYBINDINGS },
  };
}

function loadPrefs() {
  const defaults = defaultPrefs();
  try {
    const saved = JSON.parse(localStorage.getItem(LS_PREFS) || '{}');
    return {
      ...defaults,
      ...saved,
      unicodeDisplay: Boolean(saved.unicodeDisplay),
      unicodeAutoInput: Boolean(saved.unicodeAutoInput),
      symbolNotation: saved.symbolNotation === 'unicode' ? 'unicode' : 'ascii',
      keybindings: normalizeKeybindings(saved.keybindings),
    };
  } catch {
    return defaults;
  }
}

function templateFor(name) {
  if (name.endsWith('.tla')) {
    const mod = name.slice(0, -4);
    return `---- MODULE ${mod} ----\nEXTENDS Integers\n\n\n====\n`;
  }
  return 'SPECIFICATION Spec\n\n';
}

const LS_COURSE_PROGRESS = 'tlaplus-studio.course.v1';
const COURSE_EXPECTED_LABELS = {
  success: '✓ エラーなし',
  'invariant-violation': '✕ 不変条件違反',
  deadlock: '✕ デッドロック',
};

const PROVENANCE_LABELS = {
  original: '独自実装（教育用モデル）',
  adapted: '既存モデルを改変',
  'third-party': '第三者提供',
  unverified: '出所未確認',
};

function courseExpectedLabel(expected) {
  return COURSE_EXPECTED_LABELS[expected] || expected;
}

function provenanceLabel(provenance) {
  return PROVENANCE_LABELS[provenance] || provenance || '未記載';
}

function loadCourseProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_COURSE_PROGRESS) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function matchesCourseExpected(result, expected) {
  const kind = result?.outcome?.kind;
  if (expected === 'success') return Boolean(result?.ok) && (kind === 'success' || result?.exhaustive === true);
  if (expected === 'invariant-violation') return kind === 'invariant-violation';
  if (expected === 'deadlock') return kind === 'deadlock';
  return false;
}

const BATCH_PROFILES = [
  { id: 'current', label: '現在の設定' },
  { id: 'simulation', label: 'Simulation 10,000' },
  { id: 'large-bfs', label: '大規模 BFS' },
  { id: 'apalache', label: 'Apalache 10' },
];

function batchProfileLabel(id) {
  return BATCH_PROFILES.find((p) => p.id === id)?.label || id;
}

function batchOptionsFor(profile, base) {
  if (profile === 'simulation') {
    return {
      ...base, backend: 'tlc', mode: 'simulate', depth: 100, simulations: 10000,
      timeoutSec: Math.max(base.timeoutSec, 300), memoryMb: Math.max(base.memoryMb, 2048),
    };
  }
  if (profile === 'large-bfs') {
    return {
      ...base, backend: 'tlc', mode: 'bfs', workers: 8,
      timeoutSec: Math.max(base.timeoutSec, 1800), memoryMb: Math.max(base.memoryMb, 4096),
      diskMb: Math.max(base.diskMb, 4096), dumpGraph: false, continueOnViolation: false,
    };
  }
  if (profile === 'apalache') {
    return {
      ...base, backend: 'apalache', apalacheLength: base.apalacheLength || 10,
      timeoutSec: Math.max(base.timeoutSec, 600), memoryMb: Math.max(base.memoryMb, 4096),
      diskMb: Math.max(base.diskMb, 2048),
    };
  }
  return { ...base };
}

function buildDefaultBatchJobs(files, currentMainId) {
  const tlas = files.filter((f) => f.name.endsWith('.tla'));
  const cfgs = files.filter((f) => f.name.endsWith('.cfg'));
  const currentMain = tlas.find((f) => f.id === currentMainId) || tlas[0];
  return cfgs.map((cfg, i) => {
    const base = cfg.name.replace(/\.cfg$/i, '');
    const match = tlas.find((f) => {
      const modBase = f.name.replace(/\.tla$/i, '');
      return base === modBase || base.startsWith(modBase) || modBase.startsWith(base) || moduleNameOf(f.content) === base;
    });
    const target = match || currentMain;
    return {
      id: `batch-job-${i}-${cfg.id}`,
      cfgId: cfg.id,
      cfgName: cfg.name,
      mainId: target?.id || null,
      mainName: target?.name || '',
      profile: 'current',
      enabled: true,
    };
  });
}

const initialWorkspace = loadWorkspace();
const initialPrefs = loadPrefs();
const hasStoredWorkspace = (() => {
  try {
    return Boolean(localStorage.getItem(LS_WS));
  } catch {
    return false;
  }
})();

export default function App() {
  const [files, setFiles] = useState(initialWorkspace.files);
  const [activeId, setActiveId] = useState(initialWorkspace.activeId);
  const [mainId, setMainId] = useState(initialWorkspace.mainId);
  const [cfgId, setCfgId] = useState(initialWorkspace.cfgId);

  const [sample, setSample] = useState(hasStoredWorkspace ? '' : initialPrefs.sample);
  const [rightTab, setRightTab] = useState('result');
  const [translations, setTranslations] = useState({});
  const [translatedName, setTranslatedName] = useState('');
  const [log, setLog] = useState([]);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState({ kind: 'idle', message: '待機中' });
  const [serverDiagItems, setServerDiagItems] = useState([]);
  const [localVersion, setLocalVersion] = useState(0);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [health, setHealth] = useState('checking');
  const [workers, setWorkers] = useState(initialPrefs.workers);
  const [timeoutSec, setTimeoutSec] = useState(initialPrefs.timeoutSec);
  const [memoryMb, setMemoryMb] = useState(initialPrefs.memoryMb);
  const [diskMb, setDiskMb] = useState(initialPrefs.diskMb);
  const [split, setSplit] = useState(54);
  const [alert, setAlert] = useState(null);
  const [symbolIndex, setSymbolIndex] = useState([]);
  const [referenceResult, setReferenceResult] = useState(null);

  const [traceIndex, setTraceIndex] = useState(null);
  const [showOptions, setShowOptions] = useState(false);
  const [backend, setBackend] = useState(initialPrefs.backend || 'tlc');
  const [apalacheLength, setApalacheLength] = useState(initialPrefs.apalacheLength || 10);
  const [mode, setMode] = useState(initialPrefs.mode);
  const [depth, setDepth] = useState(initialPrefs.depth);
  const [simulations, setSimulations] = useState(initialPrefs.simulations);
  const [dfidDepth, setDfidDepth] = useState(initialPrefs.dfidDepth);
  const [seed, setSeed] = useState(initialPrefs.seed);
  const [coverageMin, setCoverageMin] = useState(initialPrefs.coverageMin);
  const [maxSetSize, setMaxSetSize] = useState(initialPrefs.maxSetSize);
  const [checkDeadlock, setCheckDeadlock] = useState(initialPrefs.checkDeadlock);
  const [continueOnViolation, setContinueOnViolation] = useState(initialPrefs.continueOnViolation);
  const [diffTrace, setDiffTrace] = useState(initialPrefs.diffTrace);
  const [dumpGraph, setDumpGraph] = useState(initialPrefs.dumpGraph);
  const [emacsMode, setEmacsMode] = useState(initialPrefs.emacsMode);
  const [unicodeDisplay, setUnicodeDisplay] = useState(Boolean(initialPrefs.unicodeDisplay));
  const [unicodeAutoInput, setUnicodeAutoInput] = useState(Boolean(initialPrefs.unicodeAutoInput));
  const [symbolNotation, setSymbolNotation] = useState(initialPrefs.symbolNotation || 'ascii');
  const [keybindings, setKeybindings] = useState(initialPrefs.keybindings);
  const [history, setHistory] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [runMeta, setRunMeta] = useState(null);
  const [showAbout, setShowAbout] = useState(false);
  const [showCommands, setShowCommands] = useState(false);
  const [showKeybindings, setShowKeybindings] = useState(false);
  const [showBatch, setShowBatch] = useState(false);
  const [showCourse, setShowCourse] = useState(false);
  const [showRepl, setShowRepl] = useState(false);
  const [showReplCourse, setShowReplCourse] = useState(false);
  const [replInitial, setReplInitial] = useState('');
  const [showPalette, setShowPalette] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [courseProgress, setCourseProgress] = useState(loadCourseProgress);
  const [batchJobs, setBatchJobs] = useState([]);
  const [batchResults, setBatchResults] = useState({});
  const [batchRunning, setBatchRunning] = useState(false);
  const [outlineQuery, setOutlineQuery] = useState('');
  const [outlineScope, setOutlineScope] = useState('file');
  const [healthInfo, setHealthInfo] = useState(null);
  const [evalExpr, setEvalExpr] = useState('');
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalResult, setEvalResult] = useState(null);
  const [editorIssue, setEditorIssue] = useState(null);

  const filesRef = useRef(files);
  const activeIdRef = useRef(activeId);
  const mainIdRef = useRef(mainId);
  const cfgIdRef = useRef(cfgId);
  const stackRef = useRef(null);
  const editorsRef = useRef(new Map());
  const serverDiagsRef = useRef(new Map());
  const localDiagsRef = useRef(new Map());
  const localSigRef = useRef(new Map());
  const symbolIndexRef = useRef([]);
  const definitionRef = useRef(null);
  const referencesRef = useRef(null);
  const renameRef = useRef(null);
  const pendingJumpRef = useRef(null);
  const pendingTranslatedJumpRef = useRef(null);
  const batchCancelRef = useRef(null);
  const importSelectRef = useRef(null);
  const abortRef = useRef(null);
  const logRef = useRef(null);
  const fileInputRef = useRef(null);
  const translatedHostRef = useRef(null);
  const transViewRef = useRef(null);
  const workspaceRef = useRef(null);
  const dragging = useRef(false);
  const runLogRef = useRef([]);
  const emacsModeRef = useRef(emacsMode);
  const unicodeDisplayRef = useRef(unicodeDisplay);
  const unicodeAutoInputRef = useRef(unicodeAutoInput);
  const openReplWithExpression = useCallback((expr) => {
    setReplInitial(expr || '');
    setShowRepl(true);
  }, []);

  const activeFile = files.find((f) => f.id === activeId) || files[0];
  const mainFile = files.find((f) => f.id === mainId && f.name.endsWith('.tla'))
    || files.find((f) => f.name.endsWith('.tla'));
  const cfgFile = files.find((f) => f.id === cfgId && f.name.endsWith('.cfg'))
    || files.find((f) => f.name.endsWith('.cfg'));
  const translatedNames = Object.keys(translations);
  const translated = translations[translatedName] || '';
  const activeOutline = symbolIndex.find((x) => x.fileId === activeId)?.symbols || [];
  const outlineSource = outlineScope === 'file'
    ? activeOutline
    : symbolIndex.flatMap((x) => x.symbols || []);
  const outlineNeedle = outlineQuery.trim().toLowerCase();
  const outlineFiltered = outlineSource.filter((s) => {
    if (!outlineNeedle) return true;
    return s.name.toLowerCase().includes(outlineNeedle)
      || (KIND_LABELS[s.kind] || s.kind).toLowerCase().includes(outlineNeedle);
  });
  const OUTLINE_KIND_ORDER = ['module', 'algorithm', 'processVar', 'procedure', 'constant', 'variable',
    'operator', 'theorem', 'param', 'boundVar', 'pcalVariable', 'label', 'cfg'];
  const outlineGroups = Object.entries(outlineFiltered.reduce((groups, symbol) => {
    (groups[symbol.kind] ||= []).push(symbol);
    return groups;
  }, {})).sort((a, b) => {
    const ai = OUTLINE_KIND_ORDER.indexOf(a[0]);
    const bi = OUTLINE_KIND_ORDER.indexOf(b[0]);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
  const cfgFiles = files.filter((f) => f.name.endsWith('.cfg'));
  const cfgModel = cfgFile ? parseConfig(cfgFile.content) : null;
  const cfgWarnings = cfgModel ? validateConfig(cfgModel) : [];
  const traceCount = result?.traceData?.totalStates
    || result?.traceData?.states?.length
    || result?.traceSummary?.totalStates
    || result?.trace?.length
    || 0;
  const versions = healthInfo?.versions;
  const studioVersion = versions?.studio || '0.9.0';
  const tlaToolsLabel = versions?.tlaTools
    ? `${versions.tlaTools.implementation} (${versions.tlaTools.release})`
    : '—';
  const tlcBuild = versions?.tlc || '—';
  const dockerInfo = healthInfo?.docker;
  const containerEngine = dockerInfo?.engine || 'docker';
  const containerLabel = containerEngine === 'podman' ? 'Podman' : 'Docker';

  useEffect(() => { filesRef.current = files; }, [files]);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => { mainIdRef.current = mainId; }, [mainId]);
  useEffect(() => { cfgIdRef.current = cfgId; }, [cfgId]);
  useEffect(() => { emacsModeRef.current = emacsMode; }, [emacsMode]);
  useEffect(() => {
    unicodeDisplayRef.current = unicodeDisplay;
    unicodeAutoInputRef.current = unicodeAutoInput;
  }, [unicodeDisplay, unicodeAutoInput]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_WS, JSON.stringify({ files, activeId, mainId, cfgId }));
    } catch {
      // storage quota — ignore
    }
  }, [files, activeId, mainId, cfgId]);

  useEffect(() => {
    localStorage.setItem(LS_PREFS, JSON.stringify({
      sample, workers, timeoutSec, memoryMb, diskMb, backend, apalacheLength, mode, depth, simulations, dfidDepth, seed,
      coverageMin, maxSetSize, checkDeadlock, continueOnViolation, diffTrace, dumpGraph, emacsMode,
      unicodeDisplay, unicodeAutoInput, symbolNotation,
      keybindings,
    }));
  }, [sample, workers, timeoutSec, memoryMb, diskMb, backend, apalacheLength, mode, depth, simulations, dfidDepth, seed,
    coverageMin, maxSetSize, checkDeadlock, continueOnViolation, diffTrace, dumpGraph, emacsMode,
    unicodeDisplay, unicodeAutoInput, symbolNotation, keybindings]);

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await listRuns());
    } catch (err) {
      console.warn('実行履歴を読み込めませんでした', err);
    }
  }, []);

  useEffect(() => { refreshHistory(); }, [refreshHistory]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => { setHealth(d.ok ? 'ok' : 'error'); setHealthInfo(d); })
      .catch(() => setHealth('error'));
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  // ---- workspace symbol index (outline / go-to-definition / references) ----
  useEffect(() => {
    let cancelled = false;
    const totalBytes = files.reduce((sum, f) => sum + f.content.length, 0);
    const delay = totalBytes > 1_000_000 ? 1500 : totalBytes > 300_000 ? 800 : 300;
    const timer = setTimeout(async () => {
      try {
        const index = await analyzeWorkspace(filesRef.current, symbolIndexRef.current);
        if (cancelled) return;
        symbolIndexRef.current = index;
        setSymbolIndex(index);
      } catch (err) {
        console.warn('シンボル解析に失敗しました', err);
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [files]);

  const updateFileContent = useCallback((id, content) => {
    setFiles((prev) => {
      const current = prev.find((f) => f.id === id);
      if (!current || current.content === content) return prev;
      return prev.map((f) => (f.id === id ? { ...f, content } : f));
    });
    if (serverDiagsRef.current.has(id)) {
      serverDiagsRef.current.delete(id);
      setServerDiagItems((prev) => prev.filter((d) => d.fileId !== id));
    }
    setStatus((prev) => (prev.kind === 'run' ? prev : { kind: 'idle', message: '編集中' }));
    setSample((prev) => (prev === '' ? prev : ''));
  }, []);

  // ---- editors (one CodeMirror instance per file, stacked and toggled) ----
  useEffect(() => {
    const stack = stackRef.current;
    if (!stack) return;
    const map = editorsRef.current;

    const getCompletionContext = (fileId) => {
      const list = filesRef.current;
      const current = symbolIndexRef.current.find((x) => x.fileId === fileId);
      return {
        currentFileId: fileId,
        scopes: current?.scopes || [],
        fileSymbols: current?.symbols || [],
        modules: list.filter((f) => f.name.endsWith('.tla')).map((f) => moduleNameOf(f.content)).filter(Boolean),
        symbols: symbolIndexRef.current.flatMap((x) => x.symbols),
      };
    };
    const mainSpecText = () => {
      const list = filesRef.current;
      const main = list.find((f) => f.id === mainIdRef.current) || list.find((f) => f.name.endsWith('.tla'));
      return main?.content || '';
    };

    for (const file of files) {
      let entry = map.get(file.id);
      if (entry && !stack.contains(entry.host)) {
        // The host was detached (e.g. a fast-refresh remount); rebuild it.
        try { entry.view.destroy(); } catch { /* ignore */ }
        entry.host.remove();
        map.delete(file.id);
        entry = null;
      }
      if (!entry) {
        const host = document.createElement('div');
        host.className = 'editor-slot';
        stack.appendChild(host);
        const isCfg = file.name.endsWith('.cfg');
        let view;
        try {
          view = createEditor({
          parent: host,
          doc: file.content,
          language: isCfg ? cfgLanguage : tlaLanguage,
          completion: isCfg
            ? cfgCompletionSource(mainSpecText)
            : makeTlaCompletionSource(() => getCompletionContext(file.id)),
          linterSource: isCfg ? null : async (v) => {
            const text = v.state.doc.toString();
            const local = await localLint(text);
            const sig = local.map((d) => `${d.from}:${d.to}:${d.message}`).join('|');
            if (localSigRef.current.get(file.id) !== sig) {
              localSigRef.current.set(file.id, sig);
              localDiagsRef.current.set(file.id, local);
              setLocalVersion((x) => x + 1);
            }
            return [...local, ...(serverDiagsRef.current.get(file.id) || [])];
          },
          onDefinition: isCfg ? null : (v, pos) => definitionRef.current?.(v, file.id, pos),
          onReferences: isCfg ? null : (v, pos) => referencesRef.current?.(v, file.id, pos),
          onRename: isCfg ? null : (v, pos) => renameRef.current?.(v, file.id, pos),
          emacsEnabled: () => emacsModeRef.current,
          unicodeDisplay: unicodeDisplayRef.current,
          unicodeAutoInput: () => unicodeAutoInputRef.current,
          onTryRepl: openReplWithExpression,
          onChange: (value) => updateFileContent(file.id, value),
            onCursor: (c) => {
              if (activeIdRef.current === file.id) setCursor(c);
            },
          });
          setEditorIssue(null);
        } catch (err) {
          console.error('エディタの初期化に失敗しました', err);
          setEditorIssue(String(err?.message || err));
          host.remove();
          continue;
        }
        entry = { view, host, isCfg };
        map.set(file.id, entry);
      } else {
        setDoc(entry.view, file.content);
      }
      entry.host.style.display = file.id === activeId ? 'block' : 'none';
    }

    for (const [id, entry] of [...map]) {
      if (files.some((f) => f.id === id)) continue;
      entry.view.destroy();
      entry.host.remove();
      map.delete(id);
      localDiagsRef.current.delete(id);
      localSigRef.current.delete(id);
    }

    const activeEntry = map.get(activeId);
    if (activeEntry) {
      requestAnimationFrame(() => activeEntry.view.requestMeasure());
    }
  }, [files, activeId, updateFileContent, openReplWithExpression]);

  // Destroy all editors when the component unmounts (including HMR remounts).
  useEffect(() => {
    const map = editorsRef.current;
    return () => {
      for (const entry of map.values()) {
        try { entry.view.destroy(); } catch { /* ignore */ }
        entry.host.remove();
      }
      map.clear();
    };
  }, []);

  // ---- read-only editor for generated TLA+ ----
  useEffect(() => {
    if (!translatedHostRef.current || transViewRef.current) return;
    transViewRef.current = createEditor({
      parent: translatedHostRef.current,
      doc: '',
      language: tlaLanguage,
      readOnly: true,
      emacsEnabled: () => emacsModeRef.current,
    });
    if (unicodeDisplayRef.current) setEditorUnicodeDisplay(transViewRef.current, true);
    return () => {
      transViewRef.current?.destroy();
      transViewRef.current = null;
    };
  }, []);

  useEffect(() => {
    setDoc(transViewRef.current, translated);
  }, [translated]);

  useEffect(() => {
    for (const entry of editorsRef.current.values()) {
      setEditorUnicodeDisplay(entry.view, unicodeDisplay);
    }
    if (transViewRef.current) setEditorUnicodeDisplay(transViewRef.current, unicodeDisplay);
  }, [unicodeDisplay, files, activeId]);

  useEffect(() => {
    if (rightTab === 'translated') {
      requestAnimationFrame(() => transViewRef.current?.requestMeasure());
    }
  }, [rightTab]);

  // ---- jump to a line in the generated TLA+ (trace action) ----
  useEffect(() => {
    if (rightTab !== 'translated' || !translated) return;
    const pending = pendingTranslatedJumpRef.current;
    if (!pending) return;
    pendingTranslatedJumpRef.current = null;
    const offset = lineColToOffset(translated, pending.line || 1, pending.col || 1);
    requestAnimationFrame(() => {
      const view = transViewRef.current;
      if (!view) return;
      goToOffset(view, offset);
      view.focus();
    });
  }, [rightTab, translated, translatedName]);

  // ---- apply a queued cross-file jump after the target editor exists ----
  useEffect(() => {
    const pending = pendingJumpRef.current;
    if (!pending || pending.fileId !== activeId) return;
    const entry = editorsRef.current.get(pending.fileId);
    if (!entry) return;
    pendingJumpRef.current = null;
    requestAnimationFrame(() => goToOffset(entry.view, pending.offset));
  }, [activeId, files]);

  // ---- imported file selection (ids are known only after state update) ----
  useEffect(() => {
    const selection = importSelectRef.current;
    if (!selection) return;
    importSelectRef.current = null;
    const byName = (n) => files.find((f) => f.name === n);
    const active = byName(selection.activeName);
    if (active) setActiveId(active.id);
    if (selection.mainName) {
      const main = byName(selection.mainName);
      if (main) setMainId(main.id);
    }
    if (selection.cfgName) {
      const cfg = byName(selection.cfgName);
      if (cfg) setCfgId(cfg.id);
    }
  }, [files]);

  const openFile = (id) => {
    setActiveId(id);
    pendingJumpRef.current = null;
  };

  const openFileAt = useCallback((fileId, offset) => {
    const entry = editorsRef.current.get(fileId);
    if (fileId === activeIdRef.current && entry) {
      goToOffset(entry.view, offset);
      return;
    }
    pendingJumpRef.current = { fileId, offset };
    setActiveId(fileId);
  }, []);

  const targetKey = (item) => item ? `${item.fileId}:${item.from}:${item.to}` : '';
  const analysisForFile = (fileId) => symbolIndexRef.current.find((x) => x.fileId === fileId);
  const globalSymbols = (entry, name) => (entry?.symbols || []).filter((s) =>
    s.name === name && s.scopeDepth === 0 && s.kind !== 'param' && s.kind !== 'boundVar');
  const pickNearest = (defs, pos) => defs
    .filter((d) => d.from <= pos)
    .sort((a, b) => b.from - a.from)[0] || defs[0];

  const resolveDefinition = (fileId, pos, name) => {
    const entry = analysisForFile(fileId);
    const scoped = entry ? resolveBinding(entry.scopes, pos, name) : null;
    if (scoped) return { target: scoped, candidates: [scoped] };

    const local = globalSymbols(entry, name);
    if (local.length > 0) {
      const target = pickNearest(local, pos);
      return { target, candidates: local };
    }

    const cross = [];
    for (const item of symbolIndexRef.current) {
      if (item.fileId === fileId) continue;
      cross.push(...globalSymbols(item, name));
    }
    return { target: cross.length === 1 ? cross[0] : null, candidates: cross };
  };

  const collectReferences = (target, name) => {
    if (!target) return [];
    const targetId = targetKey(target);
    const out = [];
    const seen = new Set();
    const add = (item) => {
      const key = targetKey(item);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(item);
    };
    add(target);

    for (const entry of symbolIndexRef.current) {
      for (const ref of entry.refs || []) {
        if (ref.name !== name) continue;
        const scoped = resolveBinding(entry.scopes, ref.from, name);
        if (scoped) {
          if (targetKey(scoped) === targetId) add(ref);
          continue;
        }
        if (target.scopeDepth > 0) continue;
        if (entry.fileId === target.fileId) {
          const local = pickNearest(globalSymbols(entry, name), ref.from);
          if (!local || targetKey(local) === targetId) add(ref);
          continue;
        }
        if (globalSymbols(entry, name).length > 0) continue;
        add(ref);
      }
    }
    return out;
  };

  const goToDefinitionAt = useCallback((view, fileId, pos) => {
    const text = view.state.doc.toString();
    const w = wordAt(text, pos);
    if (!w) return;
    const { target, candidates } = resolveDefinition(fileId, pos, w.word);
    if (target) {
      openFileAt(target.fileId, target.from);
      setStatus({ kind: 'ok', message: `${w.word} の定義へ移動` });
      return;
    }
    if (candidates.length > 1) {
      setReferenceResult({ mode: 'def', name: w.word, items: candidates });
      setRightTab('references');
      setStatus({ kind: 'idle', message: `${w.word} の定義候補が ${candidates.length} 件あります` });
      return;
    }
    setStatus({ kind: 'idle', message: `定義が見つかりません: ${w.word}` });
  }, [openFileAt]);

  const findReferencesAt = useCallback((view, fileId, pos) => {
    const w = wordAt(view.state.doc.toString(), pos);
    if (!w) return;
    const { target, candidates } = resolveDefinition(fileId, pos, w.word);
    if (!target && candidates.length === 0) {
      setStatus({ kind: 'idle', message: `"${w.word}" の定義が見つかりません` });
      return;
    }
    const refs = target ? collectReferences(target, w.word) : [];
    const definitions = target ? [target] : candidates;
    setReferenceResult({ mode: 'refs', name: w.word, items: refs, definitions, fromFileId: fileId });
    setRightTab('references');
    setStatus({ kind: 'idle', message: `${w.word} の参照 ${refs.length} 件` });
  }, []);

  const renameSymbolAt = useCallback((view, fileId, pos) => {
    const w = wordAt(view.state.doc.toString(), pos);
    if (!w) return;
    const { target, candidates } = resolveDefinition(fileId, pos, w.word);
    if (!target) {
      setStatus({
        kind: 'idle',
        message: candidates.length > 1
          ? `"${w.word}" の定義が複数あります。定義候補を選択してください`
          : `"${w.word}" の定義が見つかりません`,
      });
      return;
    }
    const positions = collectReferences(target, w.word);
    const newName = window.prompt(`"${w.word}" を新しい名前に変更`, w.word);
    if (!newName || newName === w.word) return;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(newName)) {
      setAlert('識別子として使用できない名前です');
      return;
    }
    if (!window.confirm(`"${w.word}" を "${newName}" に変更します（${positions.length} 箇所）。よろしいですか？`)) return;

    const byFile = new Map();
    for (const item of positions) {
      const list = byFile.get(item.fileId) || [];
      list.push({ from: item.from, to: item.to });
      byFile.set(item.fileId, list);
    }
    setFiles((prev) => prev.map((file) => {
      const list = byFile.get(file.id);
      if (!list) return file;
      let content = file.content;
      for (const p of [...list].sort((a, b) => b.from - a.from)) {
        content = content.slice(0, p.from) + newName + content.slice(p.to);
      }
      return { ...file, content };
    }));
    setStatus({ kind: 'ok', message: `"${w.word}" → "${newName}"（${positions.length} 箇所）` });
  }, []);

  useEffect(() => {
    definitionRef.current = goToDefinitionAt;
    referencesRef.current = findReferencesAt;
    renameRef.current = renameSymbolAt;
  }, [goToDefinitionAt, findReferencesAt, renameSymbolAt]);

  // ---- TLA+ / TLC operations ----
  const applyTranslations = useCallback((res) => {
    const map = res.translations
      || (res.translated ? { [res.main || mainFile?.name || 'Spec.tla']: res.translated } : {});
    setTranslations(map);
    const names = Object.keys(map);
    setTranslatedName((prev) => {
      if (res.main && map[res.main]) return res.main;
      if (prev && map[prev]) return prev;
      return names[0] || '';
    });
  }, [mainFile?.name]);

  const applyServerDiagnostics = useCallback((list) => {
    const { items, byFile } = toDiagItems(list || [], filesRef.current, mainIdRef.current);
    serverDiagsRef.current = byFile;
    setServerDiagItems(items);
    requestAnimationFrame(() => {
      for (const entry of editorsRef.current.values()) forceLinting(entry.view);
    });
  }, []);

  const workspacePayload = () => filesRef.current.map((f) => ({ name: f.name, content: f.content }));

  const onTranslate = useCallback(async () => {
    if (busy || running) return;
    setBusy('translate');
    setAlert(null);
    setStatus({ kind: 'run', message: 'PlusCal を変換中…' });
    try {
      const res = await translateWorkspace(workspacePayload(), mainFile?.name);
      applyTranslations(res);
      setRightTab('translated');
      setStatus(res.ok
        ? { kind: 'ok', message: '変換しました（生成 TLA+ タブ）' }
        : { kind: 'error', message: '変換エラーがあります' });
      if (!res.ok) {
        applyServerDiagnostics(res.diagnostics);
        setRightTab('diagnostics');
      } else if (translatedNames.length > 1) {
        setStatus({ kind: 'ok', message: `${Object.keys(res.translations || {}).length} ファイルを変換しました` });
      }
    } catch (err) {
      setAlert(String(err?.message || err));
      setStatus({ kind: 'error', message: '変換に失敗しました' });
    } finally {
      setBusy(null);
    }
  }, [busy, running, mainFile?.name, applyTranslations, applyServerDiagnostics, translatedNames.length]);

  const onLint = useCallback(async () => {
    if (busy || running) return;
    setBusy('lint');
    setAlert(null);
    setStatus({ kind: 'run', message: 'SANY で解析中…' });
    try {
      const res = await lintWorkspace(workspacePayload(), mainFile?.name);
      applyTranslations(res);
      applyServerDiagnostics(res.diagnostics);
      const list = res.diagnostics || [];
      const errors = list.filter((d) => d.severity !== 'warning').length;
      const warnings = list.length - errors;
      setRightTab('diagnostics');
      setStatus(res.ok
        ? { kind: 'ok', message: warnings ? `Lint 完了（警告 ${warnings} 件）` : 'Lint 完了：問題はありません' }
        : { kind: 'error', message: `Lint エラー ${errors} 件` });
      if (!res.ok && list.length === 0) setAlert(res.output || 'SANY がエラーを報告しました');
    } catch (err) {
      setAlert(String(err?.message || err));
      setStatus({ kind: 'error', message: 'Lint に失敗しました' });
    } finally {
      setBusy(null);
    }
  }, [busy, running, mainFile?.name, applyTranslations, applyServerDiagnostics]);

  const onEvaluate = useCallback(async () => {
    if (evalBusy) return;
    if (!mainFile) { setAlert('検証対象の .tla ファイルがありません'); return; }
    if (!evalExpr.trim()) return;
    setEvalBusy(true);
    setEvalResult(null);
    try {
      const res = await evaluate({
        files: workspacePayload(),
        main: mainFile.name,
        cfg: cfgFile?.content || DEFAULT_CFG,
        expression: evalExpr,
      });
      setEvalResult(res);
    } catch (err) {
      setEvalResult({ ok: false, error: String(err?.message || err) });
    } finally {
      setEvalBusy(false);
    }
  }, [evalBusy, evalExpr, mainFile, cfgFile]);

  const startRun = useCallback((snapshot, mainName, cfgText, cfgName, opts, meta = {}) => {
    if (running) return;
    abortRef.current?.();
    setResult(null);
    setLog([]);
    setTraceIndex(null);
    setRunMeta({ ...meta, mainName, fromHistory: false });
    setServerDiagItems([]);
    serverDiagsRef.current = new Map();
    setRunning(true);
    setBusy('verify');
    setRightTab('result');
    setStatus({ kind: 'run', message: 'TLC 実行中…' });
    runLogRef.current = [];

    const cancel = verify({
      files: snapshot,
      main: mainName,
      cfg: cfgText,
      options: opts,
    }, (ev) => {
      if (ev.type === 'status') {
        setStatus({ kind: 'run', message: ev.message });
      } else if (ev.type === 'log') {
        runLogRef.current.push(ev);
        if (runLogRef.current.length > 900) runLogRef.current.splice(0, runLogRef.current.length - 900);
        setLog((prev) => {
          const next = prev.length >= 3000 ? prev.slice(prev.length - 2999) : prev.slice();
          next.push(ev);
          return next;
        });
      } else if (ev.type === 'translations') {
        setTranslations(ev.translations || {});
        setTranslatedName((prev) => (ev.main && ev.translations?.[ev.main] ? ev.main : prev));
      } else if (ev.type === 'result') {
        setResult(ev);
        setRunning(false);
        setBusy(null);
        if (ev.diagnostics?.length) applyServerDiagnostics(ev.diagnostics);
        const count = ev.traceData?.states?.length || ev.trace?.length || 0;
        setTraceIndex(count || null);
        setStatus(ev.ok
          ? { kind: 'ok', message: '検証成功：エラーなし' }
          : { kind: 'error', message: ev.error || '検証失敗' });
        if (meta.courseKey) {
          const item = COURSE.find((c) => c.key === meta.courseKey);
          if (item) {
            if (matchesCourseExpected(ev, item.expected)) {
              setCourseProgress((prev) => {
                const next = {
                  ...prev,
                  [item.key]: { completed: true, at: Date.now(), outcome: ev.outcome?.kind || null },
                };
                try { localStorage.setItem(LS_COURSE_PROGRESS, JSON.stringify(next)); } catch { /* ignore */ }
                return next;
              });
              setStatus({ kind: 'ok', message: `例題コース ${item.chapter}「${item.title}」を完了しました` });
            } else {
              setStatus({
                kind: ev.ok ? 'idle' : 'error',
                message: `例題コース: 期待結果（${courseExpectedLabel(item.expected)}）と異なります`,
              });
            }
          }
        }

        const run = {
          id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          at: Date.now(),
          label: meta.label || mainName,
          mainName,
          cfgName,
          files: snapshot.map((f) => ({ name: f.name, content: f.content })),
          cfg: cfgText,
          options: opts,
          snapshotHash: computeSnapshotHash({
            files: snapshot, mainName, cfgName, cfg: cfgText, options: opts,
          }),
          result: ev,
          environment: {
            padVersion: healthInfo?.versions?.studio,
            engine: healthInfo?.docker?.engine,
            engineVersion: healthInfo?.docker?.engineVersion,
            tlaTools: healthInfo?.versions?.tlaTools,
            jarHash: healthInfo?.versions?.tlaTools?.sha256,
            tlc: healthInfo?.versions?.tlc,
            dockerImage: healthInfo?.docker?.image,
            dockerImageId: healthInfo?.docker?.id,
            rootless: healthInfo?.docker?.rootless,
            cgroup: healthInfo?.docker?.cgroup,
            sbom: healthInfo?.versions?.sbom,
            apalacheVersion: healthInfo?.apalache?.version,
            apalacheImageId: healthInfo?.apalache?.id,
          },
          log: runLogRef.current.slice(-500),
        };
        saveRun(run).then(() => { setSelectedRun(run); refreshHistory(); }).catch((err) => {
          console.warn('実行履歴の保存に失敗しました', err);
        });
      } else if (ev.type === 'aborted') {
        setRunning(false);
        setBusy(null);
        setStatus({ kind: 'idle', message: '実行を中断しました' });
      }
    });
    abortRef.current = cancel;
  }, [running, applyServerDiagnostics, refreshHistory, healthInfo]);

  const runOptions = () => ({
    backend, apalacheLength,
    workers, timeoutSec, memoryMb, diskMb, mode, depth, simulations, dfidDepth, seed,
    coverageMin, maxSetSize, checkDeadlock, continueOnViolation, diffTrace, dumpGraph,
  });

  const applyPreset = (key) => {
    if (!key) return;
    setDumpGraph(false);
    if (key === 'standard') {
      setBackend('tlc');
      setWorkers(2);
      setTimeoutSec(60);
      setMemoryMb(1024);
      setDiskMb(1024);
      setMode('bfs');
      setDepth(100);
      setSimulations(100);
      setDfidDepth(4);
      setMaxSetSize(0);
      setStatus({ kind: 'idle', message: 'プリセット適用: 標準' });
    } else if (key === 'large-bfs') {
      setBackend('tlc');
      setWorkers(8);
      setTimeoutSec(1800);
      setMemoryMb(4096);
      setDiskMb(4096);
      setMode('bfs');
      setMaxSetSize(0);
      setContinueOnViolation(false);
      setStatus({ kind: 'idle', message: 'プリセット適用: 大規模 BFS（8M 規模の目安）' });
    } else if (key === 'simulation') {
      setBackend('tlc');
      setWorkers(8);
      setTimeoutSec(600);
      setMemoryMb(2048);
      setDiskMb(1024);
      setMode('simulate');
      setDepth(100);
      setSimulations(10000);
      setStatus({ kind: 'idle', message: 'プリセット適用: Simulation 10,000 traces' });
    } else if (key === 'deep-dfs') {
      setBackend('tlc');
      setWorkers(4);
      setTimeoutSec(600);
      setMemoryMb(2048);
      setDiskMb(1024);
      setMode('dfs');
      setDfidDepth(50);
      setStatus({ kind: 'idle', message: 'プリセット適用: DFS 深さ 50' });
    } else if (key === 'apalache') {
      setBackend('apalache');
      setApalacheLength(10);
      setWorkers(4);
      setTimeoutSec(600);
      setMemoryMb(4096);
      setDiskMb(2048);
      setStatus({ kind: 'idle', message: 'プリセット適用: Apalache（長さ 10）' });
    }
  };

  const onRun = useCallback(() => {
    if (running) return;
    if (!mainFile) {
      setAlert('検証対象の .tla ファイルがありません');
      return;
    }
    startRun(
      workspacePayload(),
      mainFile.name,
      cfgFile?.content || DEFAULT_CFG,
      cfgFile?.name || null,
      runOptions(),
      { label: mainFile.name, courseKey: sample && SAMPLES[sample] ? sample : undefined },
    );
  }, [running, mainFile, cfgFile, startRun, backend, apalacheLength, workers, timeoutSec, memoryMb, diskMb, mode, depth,
    simulations, dfidDepth, seed, coverageMin, maxSetSize, checkDeadlock,
    continueOnViolation, diffTrace, dumpGraph, sample]);

  const stop = () => {
    abortRef.current?.();
    setRunning(false);
    setBusy(null);
    setStatus({ kind: 'idle', message: '実行を停止しました' });
  };

  const openBatch = () => {
    setBatchJobs(buildDefaultBatchJobs(filesRef.current, mainIdRef.current));
    setBatchResults({});
    setShowBatch(true);
  };

  const cancelBatch = () => {
    batchCancelRef.current?.();
  };

  const executeBatchJob = (job, snapshot, cfgFile, mainFile, opts, batchId) => new Promise((resolve) => {
    const logEntries = [];
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      batchCancelRef.current = null;
      resolve(value);
    };
    const label = `${job.cfgName} → ${mainFile.name}${job.profile === 'current' ? '' : ` [${batchProfileLabel(job.profile)}]`}`;
    const cancel = verify({
      files: snapshot.map((f) => ({ name: f.name, content: f.content })),
      main: mainFile.name,
      cfg: cfgFile.content,
      options: opts,
    }, (ev) => {
      if (ev.type === 'log') {
        logEntries.push(ev);
        if (logEntries.length > 900) logEntries.shift();
        return;
      }
      if (ev.type === 'aborted') {
        finish({ aborted: true });
        return;
      }
      if (ev.type !== 'result') return;
      const run = {
        id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        at: Date.now(),
        label,
        mainName: mainFile.name,
        cfgName: job.cfgName,
        files: snapshot.map((f) => ({ name: f.name, content: f.content })),
        cfg: cfgFile.content,
        options: opts,
        snapshotHash: computeSnapshotHash({
          files: snapshot,
          mainName: mainFile.name,
          cfgName: job.cfgName,
          cfg: cfgFile.content,
          options: opts,
        }),
        result: ev,
        environment: {
          padVersion: healthInfo?.versions?.studio,
          engine: healthInfo?.docker?.engine,
          engineVersion: healthInfo?.docker?.engineVersion,
          tlaTools: healthInfo?.versions?.tlaTools,
          jarHash: healthInfo?.versions?.tlaTools?.sha256,
          tlc: healthInfo?.versions?.tlc,
          dockerImage: healthInfo?.docker?.image,
          dockerImageId: healthInfo?.docker?.id,
          rootless: healthInfo?.docker?.rootless,
          cgroup: healthInfo?.docker?.cgroup,
          sbom: healthInfo?.versions?.sbom,
          apalacheVersion: healthInfo?.apalache?.version,
          apalacheImageId: healthInfo?.apalache?.id,
        },
        log: logEntries.slice(-500),
        batch: { id: batchId, profile: job.profile },
      };
      saveRun(run)
        .then(() => finish({ result: ev, run }))
        .catch(() => finish({ result: ev, run }));
    });
    batchCancelRef.current = () => {
      cancel();
      finish({ aborted: true });
    };
  });

  const runBatch = async () => {
    if (batchRunning) return;
    const enabled = batchJobs.filter((j) => j.enabled);
    if (enabled.length === 0) {
      setAlert('バッチ実行するジョブを選択してください');
      return;
    }
    const snapshot = filesRef.current.map((f) => ({ id: f.id, name: f.name, content: f.content }));
    const baseOptions = runOptions();
    const batchId = `batch-${Date.now().toString(36)}`;
    setBatchRunning(true);
    setBatchResults(Object.fromEntries(enabled.map((job) => [job.id, { status: 'pending' }])));
    let aborted = false;
    for (let i = 0; i < enabled.length; i++) {
      const job = enabled[i];
      if (aborted) {
        setBatchResults((prev) => ({ ...prev, [job.id]: { status: 'skipped' } }));
        continue;
      }
      setBatchResults((prev) => ({ ...prev, [job.id]: { status: 'running' } }));
      setStatus({ kind: 'run', message: `バッチ実行中 (${i + 1}/${enabled.length}): ${job.cfgName}` });
      const cfgFile = snapshot.find((f) => f.id === job.cfgId);
      const mainFileEntry = snapshot.find((f) => f.id === job.mainId);
      if (!cfgFile || !mainFileEntry) {
        const message = !cfgFile ? '設定ファイルが見つかりません' : '検証対象モジュールが見つかりません';
        setBatchResults((prev) => ({ ...prev, [job.id]: { status: 'error', result: { ok: false, error: message } } }));
        continue;
      }
      const opts = batchOptionsFor(job.profile, baseOptions);
      const outcome = await executeBatchJob(job, snapshot, cfgFile, mainFileEntry, opts, batchId);
      if (outcome.aborted) {
        setBatchResults((prev) => ({ ...prev, [job.id]: { status: 'aborted' } }));
        aborted = true;
        continue;
      }
      setBatchResults((prev) => ({
        ...prev,
        [job.id]: {
          status: outcome.result.ok ? 'ok' : 'error',
          result: outcome.result,
          run: outcome.run,
          options: opts,
        },
      }));
    }
    setBatchRunning(false);
    await refreshHistory();
    setStatus({
      kind: aborted ? 'idle' : 'ok',
      message: aborted ? 'バッチ実行を中止しました' : `バッチ実行が完了しました（${enabled.length} 件）`,
    });
  };

  const restoreWorkspaceFromRun = useCallback((run) => {
    const restored = (run.files || []).map((f) => ({ id: newId(), name: f.name, content: f.content }));
    const main = restored.find((f) => f.name === run.mainName) || restored.find((f) => f.name.endsWith('.tla'));
    const cfg = restored.find((f) => f.name === run.cfgName) || restored.find((f) => f.name.endsWith('.cfg'));
    setFiles(restored);
    setActiveId(main?.id || restored[0]?.id);
    setMainId(main?.id || restored[0]?.id);
    setCfgId(cfg?.id || null);
    const o = run.options || {};
    if (o.workers != null) setWorkers(o.workers);
    if (o.timeoutSec != null) setTimeoutSec(o.timeoutSec);
    if (o.memoryMb != null) setMemoryMb(o.memoryMb);
    if (o.diskMb != null) setDiskMb(o.diskMb);
    if (o.backend) setBackend(o.backend);
    if (o.apalacheLength != null) setApalacheLength(o.apalacheLength);
    if (o.mode) setMode(o.mode);
    if (o.depth != null) setDepth(o.depth);
    if (o.simulations != null) setSimulations(o.simulations);
    if (o.dfidDepth != null) setDfidDepth(o.dfidDepth);
    if (o.seed != null) setSeed(o.seed);
    if (o.coverageMin != null) setCoverageMin(o.coverageMin);
    if (o.maxSetSize != null) setMaxSetSize(o.maxSetSize);
    if (o.checkDeadlock != null) setCheckDeadlock(o.checkDeadlock);
    if (o.continueOnViolation != null) setContinueOnViolation(o.continueOnViolation);
    if (o.diffTrace != null) setDiffTrace(o.diffTrace);
    if (o.dumpGraph != null) setDumpGraph(o.dumpGraph);
    setSample('');
    setStatus({ kind: 'idle', message: `履歴の構成を復元しました: ${run.label}` });
  }, []);

  const showRun = (run) => {
    abortRef.current?.();
    setRunning(false);
    setBusy(null);
    setSelectedRun(run);
    setResult(run.result);
    setLog(run.log || []);
    if (run.result?.translated) {
      const name = run.mainName || 'Spec.tla';
      setTranslations((prev) => (prev[name] === run.result.translated
        ? prev
        : { ...prev, [name]: run.result.translated }));
      setTranslatedName(name);
    }
    setRunMeta({
      fromHistory: true,
      label: run.label,
      at: run.at,
      mainName: run.mainName,
      environment: run.environment,
      hash: run.snapshotHash || computeSnapshotHash(run),
    });
    const count = run.result?.traceData?.states?.length || run.result?.trace?.length || 0;
    setTraceIndex(count || null);
    setRightTab('result');
    setStatus({ kind: run.result?.ok ? 'ok' : 'error', message: `履歴を表示: ${run.label}` });
  };

  const toggleCompare = (run) => {
    setCompareIds((prev) => {
      if (prev.includes(run.id)) return prev.filter((id) => id !== run.id);
      const next = [...prev, run.id];
      return next.slice(-2);
    });
  };

  const compareRuns = compareIds
    .map((id) => history.find((run) => run.id === id))
    .filter(Boolean);

  const importRun = async (file) => {
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error('ファイルが大きすぎます（上限 5MB）');
      const data = JSON.parse(await file.text());
      const run = validateRunBundle(data);
      await saveRun(run);
      await refreshHistory();
      showRun(run);
      setStatus({ kind: 'ok', message: `実行をインポートしました: ${run.label}` });
    } catch (err) {
      setAlert(`実行履歴をインポートできません: ${err?.message || err}`);
    }
  };

  const rerunRun = (run) => {
    restoreWorkspaceFromRun(run);
    startRun(run.files, run.mainName, run.cfg, run.cfgName, run.options || {}, { label: run.label });
  };

  const removeRun = async (run) => {
    try {
      await deleteRun(run.id);
      if (selectedRun?.id === run.id) setSelectedRun(null);
      setCompareIds((prev) => prev.filter((id) => id !== run.id));
      await refreshHistory();
    } catch (err) {
      setAlert(String(err?.message || err));
    }
  };

  const clearHistory = async () => {
    if (!window.confirm('実行履歴をすべて削除しますか？')) return;
    try {
      await clearRuns();
      setSelectedRun(null);
      setCompareIds([]);
      await refreshHistory();
    } catch (err) {
      setAlert(String(err?.message || err));
    }
  };

  const exportRun = (run) => {
    downloadBlob(`run-${new Date(run.at).toISOString().replace(/[:.]/g, '-')}.json`,
      new Blob([JSON.stringify(run, null, 2)], { type: 'application/json;charset=utf-8' }));
  };

  const jumpToAction = useCallback((action) => {
    if (!action?.name) return;
    const all = filesRef.current.filter((f) => f.name.endsWith('.tla'));
    const prefer = action.module ? all.filter((f) => moduleNameOf(f.content) === action.module) : all;
    const escaped = action.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tryPatterns = [
      (list) => list.map((f) => ({ f, m: new RegExp(`^[ \\t]*${escaped}[ \\t]*:`, 'm').exec(f.content) })),
      (list) => list.map((f) => ({ f, m: new RegExp(`^[ \\t]*${escaped}[ \\t]*\\([^)]*\\)[ \\t]*==`, 'm').exec(f.content) })),
      (list) => list.map((f) => ({ f, m: new RegExp(`^[ \\t]*${escaped}[ \\t]*==`, 'm').exec(f.content) })),
    ];
    for (const build of tryPatterns) {
      for (const list of [prefer, all]) {
        const hit = build(list).find((x) => x.m);
        if (hit) {
          const offset = hit.m.index + hit.m[0].indexOf(action.name);
          openFileAt(hit.f.id, offset);
          setStatus({ kind: 'ok', message: `アクション ${action.name} の定義へ移動` });
          return;
        }
      }
    }
    setStatus({ kind: 'idle', message: `アクション ${action.name} の定義が見つかりません` });
  }, [openFileAt]);

  const jumpToTranslated = useCallback((transition) => {
    if (!transition) return;
    const entries = Object.entries(translations);
    const mainName = runMeta?.mainName || mainFile?.name || 'Spec.tla';
    let name = null;
    if (transition.module) {
      const hit = entries.find(([, text]) => moduleNameOf(text) === transition.module);
      if (hit) name = hit[0];
    }
    if (!name && result?.translated) {
      const generatedModule = moduleNameOf(result.translated);
      if (!transition.module || !generatedModule || generatedModule === transition.module) {
        name = mainName;
      }
    }
    if (!name) name = translatedName || entries[0]?.[0] || null;
    const text = name ? translations[name] || (result?.translated || '') : '';
    if (!name || !text) {
      setStatus({
        kind: 'idle',
        message: '生成 TLA+ がありません。「変換」または「検証実行」を実行してください',
      });
      return;
    }
    if (!Number.isFinite(transition.line)) {
      setStatus({ kind: 'idle', message: 'アクションの生成 TLA+ 行情報がありません' });
      return;
    }
    if (!translations[name] && result?.translated) {
      setTranslations((prev) => ({ ...prev, [name]: result.translated }));
    }
    pendingTranslatedJumpRef.current = { line: transition.line, col: transition.col };
    setTranslatedName(name);
    setRightTab('translated');
    setStatus({ kind: 'ok', message: `生成 TLA+ の L${transition.line} へ移動` });
  }, [translations, result, runMeta, mainFile, translatedName]);

  const activeEditorView = () => editorsRef.current.get(activeIdRef.current)?.view || null;

  useEffect(() => {
    const onKey = (e) => {
      if (matchesKey(e, keybindings.palette)) {
        e.preventDefault();
        e.stopPropagation();
        setShowCommands(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        onRun();
        return;
      }
      const view = activeEditorView();
      if (!view || !e.target?.closest?.('.cm-editor')) return;
      const pos = view.state.selection.main.head;
      if (matchesKey(e, keybindings.definition)) {
        e.preventDefault();
        e.stopPropagation();
        definitionRef.current?.(view, activeIdRef.current, pos);
      } else if (matchesKey(e, keybindings.references)) {
        e.preventDefault();
        e.stopPropagation();
        referencesRef.current?.(view, activeIdRef.current, pos);
      } else if (matchesKey(e, keybindings.rename)) {
        e.preventDefault();
        e.stopPropagation();
        renameRef.current?.(view, activeIdRef.current, pos);
      } else if (matchesKey(e, keybindings.format)) {
        e.preventDefault();
        e.stopPropagation();
        formatView(view);
        setStatus({ kind: 'idle', message: '整形しました' });
      } else if (matchesKey(e, keybindings.search)) {
        e.preventDefault();
        e.stopPropagation();
        openSearchView(view);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onRun, keybindings]);

  useEffect(() => {
    const move = (e) => {
      if (!dragging.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplit(Math.min(72, Math.max(28, pct)));
    };
    const up = () => { dragging.current = false; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  // ---- file operations ----
  const applySample = (key, overrides = {}) => {
    const ws = sampleWorkspace(key);
    abortRef.current?.();
    if (overrides.backend) setBackend(overrides.backend);
    if (overrides.mode) setMode(overrides.mode);
    if (overrides.checkDeadlock != null) setCheckDeadlock(overrides.checkDeadlock);
    setSample(key);
    setFiles(ws.files);
    setActiveId(ws.activeId);
    setMainId(ws.mainId);
    setCfgId(ws.cfgId);
    setTranslations({});
    setTranslatedName('');
    setResult(null);
    setLog([]);
    setTraceIndex(null);
    setRunMeta(null);
    setServerDiagItems([]);
    serverDiagsRef.current = new Map();
    localDiagsRef.current = new Map();
    localSigRef.current = new Map();
    setLocalVersion((v) => v + 1);
    setReferenceResult(null);
    setSelectedRun(null);
    setSymbolIndex([]);
    symbolIndexRef.current = [];
    setRunning(false);
    setBusy(null);
    setAlert(null);
    setStatus({ kind: 'idle', message: `サンプル「${SAMPLES[key].name}」を読み込みました` });
  };

  const loadCourseExample = (key) => {
    applySample(key);
    setShowCourse(false);
  };

  const runCourseExample = (key) => {
    if (running) return;
    const sampleDef = SAMPLES[key];
    const ws = sampleWorkspace(key);
    const overrides = { backend: 'tlc', mode: 'bfs', checkDeadlock: true };
    applySample(key, overrides);
    const main = ws.files.find((f) => f.id === ws.mainId);
    const cfg = ws.files.find((f) => f.id === ws.cfgId);
    setShowCourse(false);
    startRun(
      ws.files.map((f) => ({ name: f.name, content: f.content })),
      main.name,
      cfg.content,
      cfg.name,
      { ...runOptions(), ...overrides },
      { label: sampleDef.name, courseKey: key },
    );
  };

  const resetCourseProgress = () => {
    setCourseProgress({});
    try { localStorage.removeItem(LS_COURSE_PROGRESS); } catch { /* ignore */ }
    setStatus({ kind: 'idle', message: '例題コースの進捗をリセットしました' });
  };

  const setMainFile = (id) => {
    const f = filesRef.current.find((x) => x.id === id);
    if (!f || !f.name.endsWith('.tla')) return;
    setMainId(id);
    setStatus({ kind: 'idle', message: `検証対象: ${f.name}` });
  };

  const setCfgFile = (id) => {
    const f = filesRef.current.find((x) => x.id === id);
    if (!f || !f.name.endsWith('.cfg')) return;
    setCfgId(id);
    setStatus({ kind: 'idle', message: `使用する設定: ${f.name}` });
  };

  const newFile = () => {
    const input = window.prompt('新しいファイル名（.tla / .cfg）', 'NewModule.tla');
    if (!input) return;
    const name = safeFileName(input.trim());
    if (filesRef.current.some((f) => f.name === name)) {
      setAlert(`同名のファイルがあります: ${name}`);
      return;
    }
    const file = makeFile(name, templateFor(name));
    setFiles((prev) => [...prev, file]);
    setActiveId(file.id);
    if (name.endsWith('.tla') && !filesRef.current.some((f) => f.name.endsWith('.tla'))) setMainId(file.id);
    if (name.endsWith('.cfg') && !filesRef.current.some((f) => f.name.endsWith('.cfg'))) setCfgId(file.id);
    setSample('');
    setStatus({ kind: 'idle', message: `${name} を作成しました` });
  };

  const renameFile = (id) => {
    const f = filesRef.current.find((x) => x.id === id);
    if (!f) return;
    const input = window.prompt('新しいファイル名', f.name);
    if (!input) return;
    const name = safeFileName(input.trim());
    if (name === f.name) return;
    const oldExt = f.name.slice(f.name.lastIndexOf('.'));
    const newExt = name.slice(name.lastIndexOf('.'));
    if (oldExt !== newExt) {
      setAlert('拡張子は変更できません');
      return;
    }
    if (filesRef.current.some((x) => x.id !== id && x.name === name)) {
      setAlert(`同名のファイルがあります: ${name}`);
      return;
    }
    let content = f.content;
    if (f.name.endsWith('.tla')) {
      const newMod = name.slice(0, -4);
      if (/^[A-Za-z][A-Za-z0-9_]*$/.test(newMod)) {
        content = content.replace(/(----\s*MODULE\s+)([A-Za-z][A-Za-z0-9_]*)(\s*----)/, `$1${newMod}$3`);
      }
    }
    setFiles((prev) => prev.map((x) => (x.id === id ? { ...x, name, content } : x)));
    setSample('');
    setStatus({ kind: 'idle', message: `${f.name} → ${name}` });
  };

  const deleteFile = (id) => {
    const f = filesRef.current.find((x) => x.id === id);
    if (!f) return;
    if (filesRef.current.length === 1) {
      setAlert('最後のファイルは削除できません');
      return;
    }
    if (!window.confirm(`"${f.name}" を削除しますか？`)) return;
    const rest = filesRef.current.filter((x) => x.id !== id);
    setFiles(rest);
    if (activeId === id) setActiveId(rest[0].id);
    if (mainId === id) setMainId((rest.find((x) => x.name.endsWith('.tla')) || rest[0]).id);
    if (cfgId === id) setCfgId(rest.find((x) => x.name.endsWith('.cfg'))?.id || null);
    setSample('');
    setStatus({ kind: 'idle', message: `${f.name} を削除しました` });
  };

  const importFiles = async (picked) => {
    const list = [...(picked || [])];
    if (list.length === 0) return;
    const incomingMap = new Map();
    let skipped = 0;
    let limitHit = false;

    const addIncoming = (name, content) => {
      if (incomingMap.size >= 100) { limitHit = true; return false; }
      incomingMap.set(name, content);
      return true;
    };

    for (const file of list) {
      if (limitHit) break;
      if (file.name.toLowerCase().endsWith('.zip')) {
        if (file.size > 10_000_000) {
          setAlert(`ZIP が大きすぎます（上限 10MB）: ${file.name}`);
          continue;
        }
        let found;
        try {
          found = await readZipEntries(file);
        } catch (err) {
          setAlert(`ZIP を読み込めません: ${file.name} (${err.message})`);
          continue;
        }
        for (const entry of found) {
          const content = entry.content;
          const name = entry.name.toLowerCase().endsWith('.cfg')
            ? safeFileName(entry.name)
            : safeFileName(`${moduleNameOf(content) || entry.name.replace(/\.tla$/i, '')}.tla`);
          if (!addIncoming(name, content)) break;
        }
        continue;
      }

      const content = await file.text();
      const name = file.name.toLowerCase().endsWith('.cfg')
        ? safeFileName(file.name)
        : safeFileName(`${moduleNameOf(content) || file.name.replace(/\.tla$/i, '')}.tla`);
      addIncoming(name, content);
    }

    const incoming = [...incomingMap.entries()].map(([name, content]) => ({ name, content }));
    if (incoming.length === 0) {
      setStatus({ kind: 'idle', message: 'インポートできるファイルがありませんでした' });
      return;
    }

    const hadTla = filesRef.current.some((f) => f.name.endsWith('.tla'));
    const hadCfg = filesRef.current.some((f) => f.name.endsWith('.cfg'));
    const firstTla = incoming.find((f) => f.name.endsWith('.tla'));
    const firstCfg = incoming.find((f) => f.name.endsWith('.cfg'));

    setFiles((prev) => {
      const next = [...prev];
      for (const inc of incoming) {
        const idx = next.findIndex((f) => f.name === inc.name);
        if (idx >= 0) next[idx] = { ...next[idx], content: inc.content };
        else next.push(makeFile(inc.name, inc.content));
      }
      return next;
    });

    importSelectRef.current = {
      activeName: (firstTla || firstCfg || incoming[0]).name,
      mainName: hadTla ? undefined : firstTla?.name,
      cfgName: hadCfg ? undefined : firstCfg?.name,
    };
    setSample('');
    const skippedNote = skipped > 0 ? `（対象外 ${skipped} 件をスキップ）` : '';
    const limitNote = limitHit ? '（上限 100 ファイルに達しました）' : '';
    setStatus({ kind: 'idle', message: `${incoming.length} ファイルをインポートしました${skippedNote}${limitNote}` });
  };

  const downloadBlob = (name, blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportFile = (id) => {
    const f = filesRef.current.find((x) => x.id === id);
    if (!f) return;
    downloadBlob(f.name, new Blob([f.content], { type: 'text/plain;charset=utf-8' }));
    setStatus({ kind: 'idle', message: `${f.name} をエクスポートしました` });
  };

  const exportZip = () => {
    const entries = {};
    for (const f of filesRef.current) entries[f.name] = strToU8(f.content);
    const zipped = zipSync(entries, { level: 6 });
    downloadBlob('tlaplus-workspace.zip', new Blob([zipped], { type: 'application/zip' }));
    setStatus({ kind: 'idle', message: 'ZIP をエクスポートしました' });
  };

  // ---- diagnostics for the right pane ----
  const moduleWarnings = [];
  const warningFileIds = new Set();
  {
    const tlaFiles = files.filter((f) => f.name.endsWith('.tla'));
    const localModules = new Set(tlaFiles.map((f) => moduleNameOf(f.content)).filter(Boolean));
    for (const f of tlaFiles) {
      const mod = moduleNameOf(f.content);
      const base = f.name.slice(0, -4);
      if (mod && mod !== base) {
        moduleWarnings.push({
          fileId: f.id, fileName: f.name, severity: 'warning', source: 'studio',
          line: 1, col: 1, from: 0, message: `MODULE 名 (${mod}) とファイル名 (${base}) が一致しません`,
        });
        warningFileIds.add(f.id);
      }
      for (const m of f.content.matchAll(/^\s*EXTENDS\s+([^\n]+)/gm)) {
        const line = f.content.slice(0, m.index).split('\n').length;
        const col = m[0].indexOf('EXTENDS') + 1;
        const names = m[1].replace(/\\\*.*$/, '').split(',').map((s) => s.trim()).filter(Boolean);
        for (const name of names) {
          if (MODULE_NAMES.includes(name) || localModules.has(name)) continue;
          moduleWarnings.push({
            fileId: f.id, fileName: f.name, severity: 'warning', source: 'studio',
            line, col, message: `未解決のモジュール: ${name}`,
          });
          warningFileIds.add(f.id);
        }
      }
    }
  }

  const localDisplay = [];
  for (const [id, list] of localDiagsRef.current) {
    const file = files.find((f) => f.id === id);
    if (!file) continue;
    for (const d of list) {
      const start = offsetToLineCol(file.content, d.from);
      const end = offsetToLineCol(file.content, d.to);
      localDisplay.push({
        fileId: id,
        fileName: file.name,
        from: d.from,
        to: d.to,
        severity: d.severity,
        message: d.message,
        source: d.source,
        line: start.line,
        col: start.col,
        endLine: end.line,
        endCol: end.col,
      });
    }
  }
  void localVersion;
  const viewDiagnostics = mergeDiagItems(serverDiagItems, [...localDisplay, ...moduleWarnings]);
  const errorCount = viewDiagnostics.filter((d) => d.severity !== 'warning').length;
  const activeIsCfg = activeFile?.name?.endsWith('.cfg');
  const pluscalInWorkspace = files.some((f) => f.name.endsWith('.tla') && /--\s*algorithm\s|--\s*fair\s+algorithm\s/.test(f.content));

  const exportTrace = () => {
    if (!result) return;
    const trace = buildTrace(result);
    const data = trace
      ? {
        states: trace.states,
        transitions: trace.transitions,
        format: trace.raw ? 'text' : 'json',
        summarized: trace.summarized,
        totalStates: trace.totalStates,
        omittedStates: trace.omittedStates,
      }
      : { states: [], transitions: [], format: 'none' };
    const payload = {
      generatedAt: new Date().toISOString(),
      outcome: result.outcome || null,
      options: result.options || null,
      ...data,
    };
    downloadBlob(`tla-trace-${Date.now()}.json`,
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }));
    setStatus({ kind: 'ok', message: 'トレースを JSON でエクスポートしました' });
  };

  const jumpTo = (d) => {
    const fileName = d.fileName || d.file;
    const fileId = d.fileId || filesRef.current.find((f) => f.name === fileName)?.id;
    if (!fileId) return;
    const file = filesRef.current.find((f) => f.id === fileId);
    const offset = d.from != null ? d.from : lineColToOffset(file?.content || '', d.line || 1, d.col || 1);
    openFileAt(fileId, offset);
  };

  const copyTranslated = async () => {
    try {
      await navigator.clipboard.writeText(translated);
      setStatus({ kind: 'ok', message: '生成 TLA+ をコピーしました' });
    } catch {
      setAlert('クリップボードへのコピーに失敗しました');
    }
  };

  const exportLatexFile = async () => {
    if (busy || running) return;
    if (!mainFile) {
      setAlert('検証対象の .tla ファイルがありません');
      return;
    }
    setBusy('latex');
    setAlert(null);
    setStatus({ kind: 'run', message: 'LaTeX 変換中…' });
    try {
      const res = await exportLatex({ files: workspacePayload(), main: mainFile.name });
      downloadBlob(res.filename || `${mainFile.name.replace(/\.tla$/i, '')}.tex`,
        new Blob([res.tex], { type: 'text/x-tex;charset=utf-8' }));
      setStatus({
        kind: 'ok',
        message: res.warning
          ? 'LaTeX (.tex) をエクスポートしました（PDF 化には TeX 環境が必要）'
          : 'LaTeX (.tex) をエクスポートしました',
      });
    } catch (err) {
      setAlert(String(err?.message || err));
      setStatus({ kind: 'error', message: 'LaTeX 変換に失敗しました' });
    } finally {
      setBusy(null);
    }
  };

  const withActiveEditor = (fn) => {
    const view = activeEditorView();
    if (!view) {
      setStatus({ kind: 'idle', message: 'アクティブなエディタがありません' });
      return;
    }
    fn(view, activeIdRef.current);
  };

  const openRepl = () => {
    setReplInitial('');
    setShowRepl(true);
  };

  const toggleUnicodeDisplay = () => {
    const next = !unicodeDisplay;
    setUnicodeDisplay(next);
    setStatus({
      kind: 'idle',
      message: next ? 'Unicode表示をオンにしました（文書は変更しません）' : 'Unicode表示をオフにしました',
    });
  };

  const convertNotation = (direction) => {
    withActiveEditor((view) => {
      const result = convertViewNotation(view, direction, { selectionOnly: true });
      if (!result.changed) {
        setStatus({
          kind: 'idle',
          message: result.readOnly
            ? '読み取り専用エディタでは記号を変換できません'
            : '変換対象の記号がありません',
        });
        return;
      }
      setStatus({
        kind: 'ok',
        message: direction === 'ascii-to-unicode'
          ? `Unicode記号に変換しました（${result.count} 箇所）`
          : `ASCII記号に正規化しました（${result.count} 箇所）`,
      });
    });
  };

  const insertFromPalette = (text) => {
    const view = activeEditorView();
    if (!view) {
      setStatus({ kind: 'error', message: '挿入先のエディタがありません' });
      return;
    }
    if (activeFile?.name?.endsWith('.cfg')) {
      setStatus({ kind: 'error', message: 'TLA+ ファイルを選択してから記号を挿入してください' });
      return;
    }
    view.dispatch(view.state.replaceSelection(text));
    view.focus();
    setShowPalette(false);
    setStatus({ kind: 'ok', message: `${text} を挿入しました` });
  };

  const paletteCommands = [
    { id: 'run', group: '実行', label: '検証実行', hint: 'Ctrl+Enter', run: onRun, disabled: running },
    { id: 'batch', group: '実行', label: 'バッチ検証を開く', run: openBatch, disabled: running || batchRunning },
    { id: 'course', group: '学習', label: '例題コースを開く', run: () => setShowCourse(true) },
    { id: 'repl-course', group: '学習', label: '基礎演習（REPL）を開く', run: () => setShowReplCourse(true) },
    { id: 'comparison-guide', group: '学習', label: 'C / PlusCal / TLA+ 対比を開く', run: () => setShowComparison(true) },
    { id: 'debug', group: '実行', label: 'TLC デバッガーを開く', run: () => setShowDebug(true), disabled: running || batchRunning },
    { id: 'repl', group: '実行', label: 'TLA+ REPL を開く', run: () => setShowRepl(true) },
    { id: 'translate', group: '実行', label: 'PlusCal を TLA+ に変換', run: onTranslate, disabled: !!busy || running },
    { id: 'lint', group: '実行', label: 'SANY Lint', run: onLint, disabled: !!busy || running },
    { id: 'symbol-palette', group: '編集', label: '記号パレットを開く', run: () => setShowPalette(true) },
    { id: 'toggle-unicode-display', group: '表示', label: 'Unicode表示を切り替え', run: toggleUnicodeDisplay },
    { id: 'convert-unicode', group: '編集', label: 'Unicode記号に変換', run: () => convertNotation('ascii-to-unicode') },
    { id: 'convert-ascii', group: '編集', label: 'ASCII記号に正規化', run: () => convertNotation('unicode-to-ascii') },
    { id: 'format-doc', group: '編集', label: 'ドキュメントを整形', hint: formatKeySpec(keybindings.format), run: () => withActiveEditor((view) => { formatView(view); setStatus({ kind: 'idle', message: '整形しました' }); }) },
    { id: 'format-selection', group: '編集', label: '選択範囲を整形', run: () => withActiveEditor((view) => { formatView(view, { selectionOnly: true }); setStatus({ kind: 'idle', message: '選択範囲を整形しました' }); }) },
    { id: 'indent-more', group: '編集', label: 'インデントを増やす', run: () => withActiveEditor((view) => indentMoreView(view)) },
    { id: 'indent-less', group: '編集', label: 'インデントを減らす', run: () => withActiveEditor((view) => indentLessView(view)) },
    { id: 'comment', group: '編集', label: '行コメントを切り替え', hint: 'Ctrl+/', run: () => withActiveEditor((view) => toggleCommentView(view)) },
    { id: 'search', group: '編集', label: 'エディタ内検索', hint: formatKeySpec(keybindings.search), run: () => withActiveEditor((view) => openSearchView(view)) },
    { id: 'definition', group: 'ナビゲーション', label: '定義へ移動', hint: formatKeySpec(keybindings.definition), run: () => withActiveEditor((view, fileId) => definitionRef.current?.(view, fileId, view.state.selection.main.head)) },
    { id: 'references', group: 'ナビゲーション', label: '参照を検索', hint: formatKeySpec(keybindings.references), run: () => withActiveEditor((view, fileId) => referencesRef.current?.(view, fileId, view.state.selection.main.head)) },
    { id: 'rename', group: 'ナビゲーション', label: 'シンボル名を変更', hint: formatKeySpec(keybindings.rename), run: () => withActiveEditor((view, fileId) => renameRef.current?.(view, fileId, view.state.selection.main.head)) },
    { id: 'outline', group: '表示', label: 'アウトラインを開く', run: () => setRightTab('outline') },
    { id: 'references-tab', group: '表示', label: '参照パネルを開く', run: () => setRightTab('references') },
    { id: 'result', group: '表示', label: '結果タブを開く', run: () => setRightTab('result') },
    { id: 'trace', group: '表示', label: 'トレースタブを開く', run: () => setRightTab('trace') },
    { id: 'graph', group: '表示', label: 'グラフタブを開く', run: () => setRightTab('graph') },
    { id: 'model', group: '表示', label: 'モデルタブを開く', run: () => setRightTab('model') },
    { id: 'history', group: '表示', label: '実行履歴を開く', run: () => setRightTab('history') },
    { id: 'translated', group: '表示', label: '生成 TLA+ を開く', run: () => setRightTab('translated') },
    { id: 'diagnostics', group: '表示', label: '診断を開く', run: () => setRightTab('diagnostics') },
    { id: 'export-file', group: 'ファイル', label: '現在のファイルをエクスポート', run: () => exportFile(activeId) },
    { id: 'export-zip', group: 'ファイル', label: 'ワークスペースを ZIP エクスポート', run: exportZip },
    { id: 'export-latex', group: 'ファイル', label: 'LaTeX (.tex) をエクスポート', run: exportLatexFile, disabled: !!busy || running },
    { id: 'copy-translated', group: 'ファイル', label: '生成 TLA+ をコピー', run: copyTranslated, disabled: !translated },
    { id: 'options', group: '設定', label: 'TLC オプションを開く', run: () => setShowOptions(true) },
    { id: 'keybindings', group: '設定', label: 'キーバインド設定を開く', run: () => setShowKeybindings(true) },
    { id: 'about', group: '設定', label: 'バージョン情報（About）', run: () => setShowAbout(true) },
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo-wrap">
            <div
              className="logo"
              tabIndex={0}
              role="button"
              aria-label="バージョン情報"
              onClick={() => setShowAbout(true)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowAbout(true); } }}
            >
              TLA<span>+</span>
            </div>
            <div className="logo-tooltip" role="tooltip">
              <div className="lt-title">TLA+ Pad <b>v{studioVersion}</b></div>
              <div>TLA+ Tools: {tlaToolsLabel}</div>
              <div>TLC build: {tlcBuild}</div>
              <div>{containerLabel}: {dockerInfo?.image || '—'}</div>
              <div className="lt-hint">クリックで詳細（About）</div>
            </div>
          </div>
          <div className="brand-text">
            <h1>TLA+ Pad <span className="version-chip">v{studioVersion}</span></h1>
            <p>PlusCal C-syntax / TLA+ — 補完・Lint・モデル検査</p>
          </div>
        </div>

        <div className="top-actions">
          <button className="course-btn" onClick={() => setShowCourse(true)} title="教科書レベルの例題コース">
            ▦ 例題コース
          </button>
          <label className="select-label">
            <span>サンプル</span>
            <select value={sample} onChange={(e) => applySample(e.target.value)}>
              <option value="">カスタム</option>
              {Object.entries(SAMPLES).map(([key, s]) => (
                <option key={key} value={key}>{s.name}</option>
              ))}
            </select>
          </label>
          <div className={`health ${health}`} title="/api/health">
            <i /> {health === 'ok' ? `${containerLabel} ready` : health === 'checking' ? '接続確認中…' : `API / ${containerLabel} 未接続`}
          </div>
          <button className="about-btn" onClick={() => setShowAbout(true)} title="バージョン情報 (About)">
            About
          </button>
        </div>
      </header>

      <div className="toolbar">
        <button onClick={onTranslate} disabled={!!busy || running} title="PlusCal を TLA+ に変換">
          <span className="ico">⇄</span> 変換
        </button>
        <button onClick={onLint} disabled={!!busy || running} title="SANY による構文・意味解析">
          <span className="ico">✓</span> Lint
        </button>
        <button className="primary" onClick={onRun} disabled={!!busy || running} title="Ctrl/Cmd + Enter">
          <span className="ico">▶</span> {running ? '実行中…' : '検証実行'}
        </button>
        {running && <button className="danger" onClick={stop}>■ 停止</button>}
        <div className="spacer" />
        <label className="mini">
          workers
          <select value={workers} onChange={(e) => setWorkers(Number(e.target.value))}>
            {[1, 2, 4, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="mini">
          timeout
          <select value={timeoutSec} onChange={(e) => setTimeoutSec(Number(e.target.value))}>
            {[15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((n) => <option key={n} value={n}>{n}s</option>)}
          </select>
        </label>
        <label className="mini">
          heap
          <select value={memoryMb} onChange={(e) => setMemoryMb(Number(e.target.value))}>
            {[512, 1024, 2048, 4096, 6144, 8192].map((n) => <option key={n} value={n}>{n}MB</option>)}
          </select>
        </label>
        <button className="tool" onClick={openBatch} title="複数の設定をまとめて検証">
          ▦ バッチ
        </button>
        <button
          className={`tool ${showOptions ? 'on' : ''}`}
          onClick={() => setShowOptions((v) => !v)}
          title="TLC の詳細オプション"
        >
          ⚙ オプション
        </button>
        <button className="tool" onClick={() => setShowCommands(true)} title={`コマンドパレット (${formatKeySpec(keybindings.palette)})`}>
          ⌘ コマンド
        </button>
        <button className="tool" onClick={() => setShowDebug(true)} disabled={running || batchRunning} title="TLC デバッガーで状態をステップ実行">
          デバッグ
        </button>
        <button className="tool" onClick={() => setShowPalette(true)} title="記号パレットから演算子を挿入">
          記号
        </button>
        <button className="tool" onClick={openRepl} title="TLA+ 定数式を REPL で評価">
          REPL
        </button>
        <button className="tool" onClick={exportLatexFile} disabled={!!busy || running} title="検証対象モジュールを LaTeX (.tex) でエクスポート">
          TeX
        </button>
        <div className={`run-status ${status.kind}`} title={status.message}>
          <i /> <span>{status.message}</span>
        </div>
      </div>

      {showOptions && (
        <OptionsBar
          backend={backend} setBackend={setBackend}
          apalacheLength={apalacheLength} setApalacheLength={setApalacheLength}
          apalacheInfo={healthInfo?.apalache}
          mode={mode} setMode={setMode}
          depth={depth} setDepth={setDepth}
          simulations={simulations} setSimulations={setSimulations}
          dfidDepth={dfidDepth} setDfidDepth={setDfidDepth}
          seed={seed} setSeed={setSeed}
          coverageMin={coverageMin} setCoverageMin={setCoverageMin}
          maxSetSize={maxSetSize} setMaxSetSize={setMaxSetSize}
          diskMb={diskMb} setDiskMb={setDiskMb}
          limits={healthInfo?.limits}
          onPreset={applyPreset}
          checkDeadlock={checkDeadlock} setCheckDeadlock={setCheckDeadlock}
          continueOnViolation={continueOnViolation} setContinueOnViolation={setContinueOnViolation}
          diffTrace={diffTrace} setDiffTrace={setDiffTrace}
          dumpGraph={dumpGraph} setDumpGraph={setDumpGraph}
          emacsMode={emacsMode} setEmacsMode={setEmacsMode}
          unicodeDisplay={unicodeDisplay} setUnicodeDisplay={setUnicodeDisplay}
          unicodeAutoInput={unicodeAutoInput} setUnicodeAutoInput={setUnicodeAutoInput}
          onOpenKeybindings={() => setShowKeybindings(true)}
          onClose={() => setShowOptions(false)}
        />
      )}

      {alert && (
        <div className="alert">
          <span>{alert}</span>
          <button onClick={() => setAlert(null)}>×</button>
        </div>
      )}

      <main className="workspace" ref={workspaceRef}>
        <section className="pane left" style={{ flexBasis: `${split}%` }}>
          <div className="tabs filebar">
            <span className="pane-label">ワークスペース</span>
            <div className="tabs-spacer" />
            <button className="tool" onClick={() => fileInputRef.current?.click()} title=".tla / .cfg / .zip をインポート">
              インポート
            </button>
            <button className="tool" onClick={exportZip} title="全ファイルを ZIP でダウンロード">
              ZIP
            </button>
            <button className="tool" onClick={newFile} title="新規ファイル">＋</button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".tla,.cfg,.zip"
              hidden
              onChange={(e) => { importFiles(e.target.files); e.target.value = ''; }}
            />
          </div>

          <div className="left-body">
            <aside className="file-list">
              {files.map((f) => (
                <div
                  key={f.id}
                  className={`file-item ${f.id === activeId ? 'active' : ''}`}
                  onClick={() => openFile(f.id)}
                  title={f.name}
                >
                  <span className={`file-icon ${f.name.endsWith('.cfg') ? 'cfg' : 'tla'}`}>
                    {f.name.endsWith('.cfg') ? 'C' : 'T'}
                  </span>
                  <span className="file-name">{f.name}</span>
                  <span className="file-badges">
                    {warningFileIds.has(f.id) && <span className="badge warn" title="未解決モジュール / 名前不一致">⚠</span>}
                    {f.id === mainId && <span className="badge main" title="検証対象">▶</span>}
                    {f.id === cfgId && <span className="badge cfg" title="使用する設定">✓</span>}
                  </span>
                  <span className="file-actions">
                    {f.name.endsWith('.tla') && f.id !== mainId && (
                      <button title="検証対象にする" onClick={(e) => { e.stopPropagation(); setMainFile(f.id); }}>▶</button>
                    )}
                    {f.name.endsWith('.cfg') && f.id !== cfgId && (
                      <button title="使用する設定にする" onClick={(e) => { e.stopPropagation(); setCfgFile(f.id); }}>✓</button>
                    )}
                    <button title="エクスポート" onClick={(e) => { e.stopPropagation(); exportFile(f.id); }}>↓</button>
                    <button title="名前変更" onClick={(e) => { e.stopPropagation(); renameFile(f.id); }}>✎</button>
                    <button title="削除" onClick={(e) => { e.stopPropagation(); deleteFile(f.id); }}>×</button>
                  </span>
                </div>
              ))}
            </aside>

            <div className="editor-area">
              <div className="editor-stack" ref={stackRef} />
              {editorIssue && (
                <div className="editor-fallback">
                  <p>エディタの初期化に失敗しました</p>
                  <pre>{editorIssue}</pre>
                  <button className="primary" onClick={() => window.location.reload()}>再読み込み</button>
                </div>
              )}
              <div className="statusbar">
                <span className="file-label">{activeFile?.name || '—'}</span>
                <span className="dot">·</span>
                <span>Ln {cursor.line}, Col {cursor.col}</span>
                <div className="spacer" />
                <button
                  className={`status-toggle ${unicodeDisplay ? 'on' : ''}`}
                  onClick={toggleUnicodeDisplay}
                  title="ASCII 記号を Unicode で表示（文書は変更しません）"
                  aria-pressed={unicodeDisplay}
                >
                  Unicode表示 {unicodeDisplay ? 'ON' : 'OFF'}
                </button>
                <span>{activeIsCfg ? 'TLC 設定' : pluscalInWorkspace ? 'PlusCal → TLA+ 自動変換' : 'TLA+ モジュール'}</span>
              </div>
            </div>
          </div>
        </section>

        <div
          className="divider"
          onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); }}
          title="ドラッグで幅を変更"
        >
          <span />
        </div>

        <section className="pane right">
          <div className="tabs">
            <button className={rightTab === 'result' ? 'tab active' : 'tab'} onClick={() => setRightTab('result')}>
              結果
            </button>
            <button className={rightTab === 'trace' ? 'tab active' : 'tab'} onClick={() => setRightTab('trace')}>
              トレース {traceCount > 0 && <span className="count">{traceCount}</span>}
            </button>
            <button className={rightTab === 'graph' ? 'tab active' : 'tab'} onClick={() => setRightTab('graph')}>
              グラフ
            </button>
            <button className={rightTab === 'model' ? 'tab active' : 'tab'} onClick={() => setRightTab('model')}>
              モデル
            </button>
            <button className={rightTab === 'history' ? 'tab active' : 'tab'} onClick={() => setRightTab('history')}>
              履歴 {history.length > 0 && <span className="count">{history.length}</span>}
            </button>
            <button className={rightTab === 'translated' ? 'tab active' : 'tab'} onClick={() => setRightTab('translated')}>
              生成 TLA+
            </button>
            <button className={rightTab === 'diagnostics' ? 'tab active' : 'tab'} onClick={() => setRightTab('diagnostics')}>
              診断 {viewDiagnostics.length > 0 && <span className={errorCount ? 'count err' : 'count'}>{viewDiagnostics.length}</span>}
            </button>
            <button className={rightTab === 'outline' ? 'tab active' : 'tab'} onClick={() => setRightTab('outline')}>
              アウトライン
            </button>
            <button className={rightTab === 'references' ? 'tab active' : 'tab'} onClick={() => setRightTab('references')}>
              参照
            </button>
            <div className="tabs-spacer" />
            {rightTab === 'translated' && (
              <button className="ghost" onClick={copyTranslated} disabled={!translated}>コピー</button>
            )}
          </div>

          {rightTab === 'result' && (
            <div className="result-pane">
              {runMeta?.fromHistory && (
                <div className="history-banner">
                  <span>履歴の実行結果</span>
                  <b>{runMeta.label}</b>
                  {runMeta.hash && (
                    <span className="history-env" title={`スナップショット ${runMeta.hash}`}>
                      #{shortHash(runMeta.hash, 10)}
                    </span>
                  )}
                  {runMeta.environment?.dockerImage && (
                    <span className="history-env" title={JSON.stringify(runMeta.environment, null, 2)}>
                      {runMeta.environment.engine === 'podman' ? 'podman' : 'docker'} · {runMeta.environment.dockerImage}
                      {runMeta.environment.rootless ? ' · rootless' : ''}
                    </span>
                  )}
                  <span>{new Date(runMeta.at).toLocaleString()}</span>
                </div>
              )}
              <ResultCard result={result} running={running} status={status} onJump={jumpTo} />
              <div className="log-head">
                <span>TLC / pcal 出力</span>
                <span className="log-count">{log.length} 行</span>
              </div>
              <div className="log" ref={logRef}>
                {log.length === 0 && <div className="log-empty">「検証実行」を押すと TLC のログがここに流れます。</div>}
                {log.map((l, i) => (
                  <div key={i} className={`log-line ${/error|violat|deadlock/i.test(l.line) ? 'err' : ''}`}>
                    <span className="log-stream">{l.stream === 'stderr' ? '!' : '›'}</span>{l.line}
                  </div>
                ))}
              </div>
            </div>
          )}

          {rightTab === 'trace' && (
            <TracePanel
              result={result}
              traceIndex={traceIndex}
              setTraceIndex={setTraceIndex}
              onJumpAction={jumpToAction}
              onJumpTranslated={jumpToTranslated}
              runMeta={runMeta}
              onExport={exportTrace}
            />
          )}

          {rightTab === 'graph' && <GraphPanel result={result} />}

          {rightTab === 'model' && (
            <ModelPanel
              key={cfgFile?.id || 'none'}
              cfgFiles={cfgFiles}
              cfgFile={cfgFile}
              model={cfgModel}
              warnings={cfgWarnings}
              onSelectCfg={setCfgFile}
              onSave={(model) => { if (cfgFile) updateFileContent(cfgFile.id, serializeConfig(model)); }}
              onCreate={() => {
                const f = makeFile('model.cfg', DEFAULT_CFG);
                setFiles((prev) => [...prev, f]);
                setCfgId(f.id);
                setActiveId(f.id);
                setRightTab('model');
              }}
              onOpenText={() => { if (cfgFile) { openFile(cfgFile.id); } }}
              evalExpr={evalExpr} setEvalExpr={setEvalExpr}
              evalBusy={evalBusy} evalResult={evalResult} onEvaluate={onEvaluate}
            />
          )}

          {rightTab === 'history' && (
            <HistoryPanel
              runs={history}
              selected={selectedRun}
              compareIds={compareIds}
              compareRuns={compareRuns}
              onShow={showRun}
              onRerun={rerunRun}
              onRestore={restoreWorkspaceFromRun}
              onDelete={removeRun}
              onClear={clearHistory}
              onExport={exportRun}
              onImport={importRun}
              onToggleCompare={toggleCompare}
              onClearCompare={() => setCompareIds([])}
            />
          )}

          <div
            className={`editor-host translated ${translated ? '' : 'is-empty'}`}
            style={{ display: rightTab === 'translated' ? 'flex' : 'none' }}
          >
            <div className="translated-bar">
              {translatedNames.length > 1 && (
                <>
                  <label>表示:</label>
                  <select value={translatedName} onChange={(e) => setTranslatedName(e.target.value)}>
                    {translatedNames.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </>
              )}
              <span className="translated-name">{translatedName}</span>
            </div>
            <div className="translated-editor" ref={translatedHostRef} />
            {!translated && <div className="placeholder">「変換」または「検証実行」で生成された TLA+ がここに表示されます。</div>}
          </div>

          {rightTab === 'diagnostics' && (
            <div className="diagnostics">
              {viewDiagnostics.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">✓</div>
                  <p>診断はありません</p>
                  <small>「Lint」で SANY による意味解析を実行できます。編集中は構文エラーを自動表示します。</small>
                </div>
              ) : (
                viewDiagnostics.map((d, i) => (
                  <button key={i} className={`diag ${d.severity === 'warning' ? 'warn' : 'err'}`} onClick={() => jumpTo(d)}>
                    <span className="diag-icon">{d.severity === 'warning' ? '⚠' : '✕'}</span>
                    <span className="diag-body">
                      <span className="diag-msg">{d.message}</span>
                      <span className="diag-meta">
                        {d.fileName || d.source} · {d.line}:{d.col}{d.endLine ? `–${d.endLine}:${d.endCol ?? d.col}` : ''}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {rightTab === 'outline' && (
            <div className="outline">
              <div className="outline-head">
                <span>{outlineScope === 'file' ? `${activeFile?.name || '—'} のシンボル` : 'ワークスペースのシンボル'}</span>
                <span className="outline-count">{outlineFiltered.length} / {outlineSource.length}</span>
              </div>
              <div className="outline-tools">
                <input
                  className="outline-search"
                  value={outlineQuery}
                  placeholder="シンボルを検索…"
                  onChange={(e) => setOutlineQuery(e.target.value)}
                />
                <button className={`tool ${outlineScope === 'file' ? 'on' : ''}`} onClick={() => setOutlineScope('file')}>ファイル</button>
                <button className={`tool ${outlineScope === 'all' ? 'on' : ''}`} onClick={() => setOutlineScope('all')}>全体</button>
              </div>
              {outlineFiltered.length === 0 ? (
                <div className="empty-state compact">
                  <p>{outlineSource.length === 0 ? 'シンボルがありません' : '一致するシンボルがありません'}</p>
                  <small>TLA+ / PlusCal の定義がここに一覧表示されます。</small>
                </div>
              ) : (
                outlineGroups.map(([kind, symbols]) => (
                  <div key={kind} className="outline-group">
                    <div className="outline-group-head">
                      <span className={`kind kind-${kind}`}>{KIND_LABELS[kind] || kind}</span>
                      <span>{symbols.length}</span>
                    </div>
                    {symbols.map((s) => (
                      <button key={`${s.fileId}:${s.from}`} className="outline-item" onClick={() => openFileAt(s.fileId, s.from)}>
                        <span className="outline-name">{s.name}</span>
                        {s.fileId !== activeId && <span className="outline-file">{s.fileName}</span>}
                        <span className="outline-line">L{s.line}</span>
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}

          {rightTab === 'references' && (
            <ReferencePanel
              data={referenceResult}
              onJump={(fileId, offset) => openFileAt(fileId, offset)}
            />
          )}
        </section>
      </main>

      {showPalette && (
        <SymbolPalette
          notation={symbolNotation}
          onChangeNotation={setSymbolNotation}
          onInsert={insertFromPalette}
          onClose={() => setShowPalette(false)}
        />
      )}
      {showRepl && (
        <ReplModal
          options={runOptions()}
          initialInput={replInitial}
          onClose={() => { setShowRepl(false); setReplInitial(''); }}
          onOpenCourse={() => { setShowRepl(false); setReplInitial(''); setShowReplCourse(true); }}
        />
      )}
      {showReplCourse && (
        <ReplCourseModal options={runOptions()} onClose={() => setShowReplCourse(false)} />
      )}
      {showComparison && (
        <LanguageComparisonModal onClose={() => setShowComparison(false)} />
      )}
      {showDebug && (
        <DebuggerModal
          payload={{
            files: files.map((f) => ({ name: f.name, content: f.content })),
            main: mainFile?.name,
            cfg: cfgFile?.content || DEFAULT_CFG,
            options: runOptions(),
          }}
          onClose={() => setShowDebug(false)}
        />
      )}
      {showCourse && (
        <CourseModal
          running={running}
          progress={courseProgress}
          onLoad={loadCourseExample}
          onRun={runCourseExample}
          onResetProgress={resetCourseProgress}
          onOpenReplCourse={() => { setShowCourse(false); setShowReplCourse(true); }}
          onOpenComparison={() => { setShowCourse(false); setShowComparison(true); }}
          onClose={() => setShowCourse(false)}
        />
      )}
      {showBatch && (
        <BatchModal
          files={files}
          jobs={batchJobs}
          setJobs={setBatchJobs}
          results={batchResults}
          running={batchRunning}
          baseOptions={runOptions()}
          onRun={runBatch}
          onCancel={cancelBatch}
          onClose={() => { if (!batchRunning) setShowBatch(false); }}
          onShow={(run) => { setShowBatch(false); showRun(run); }}
          onHistory={() => { setShowBatch(false); setRightTab('history'); }}
        />
      )}
      {showCommands && (
        <CommandPalette commands={paletteCommands} onClose={() => setShowCommands(false)} />
      )}
      {showKeybindings && (
        <KeybindingsModal
          bindings={keybindings}
          onChange={(id, value) => setKeybindings((prev) => normalizeKeybindings({ ...prev, [id]: value }))}
          onReset={() => setKeybindings({ ...DEFAULT_KEYBINDINGS })}
          onClose={() => setShowKeybindings(false)}
        />
      )}
      {showAbout && (
        <AboutModal info={healthInfo} health={health} onClose={() => setShowAbout(false)} />
      )}
    </div>
  );
}

function ReferencePanel({ data, onJump }) {
  if (!data) {
    return (
      <div className="empty-state">
        <div className="empty-icon info">⌖</div>
        <p>定義・参照の検索</p>
        <small>
          エディタで識別子にカーソルを置いて <b>F12</b>（定義へ）または <b>Shift+F12</b>（参照検索）を押してください。
          Ctrl+クリックでも定義へ移動できます。
        </small>
      </div>
    );
  }
  const items = data.items || [];
  const title = data.mode === 'def' ? '定義候補' : '参照';
  return (
    <div className="references">
      <div className="ref-head">
        <span className="ref-name">{data.name}</span>
        <span className="ref-mode">{title} · {items.length} 件</span>
      </div>
      {items.length === 0 ? (
        <div className="empty-state compact">
          <p>該当する{title}はありません</p>
        </div>
      ) : (
        items.map((it, i) => (
          <button key={i} className="ref-item" onClick={() => onJump(it.fileId, it.from)}>
            <span className="ref-loc">{it.fileName}:{it.line}:{it.col}</span>
            <span className="ref-context">
              {data.mode === 'def'
                ? `${KIND_LABELS[it.kind] || it.kind} の定義`
                : it.context || it.name}
            </span>
          </button>
        ))
      )}
    </div>
  );
}

function OptionsBar({
  backend, setBackend, apalacheLength, setApalacheLength, apalacheInfo,
  mode, setMode, depth, setDepth, simulations, setSimulations, dfidDepth, setDfidDepth,
  seed, setSeed, coverageMin, setCoverageMin, maxSetSize, setMaxSetSize,
  diskMb, setDiskMb, limits, onPreset,
  checkDeadlock, setCheckDeadlock, continueOnViolation, setContinueOnViolation,
  diffTrace, setDiffTrace, dumpGraph, setDumpGraph, emacsMode, setEmacsMode,
  unicodeDisplay, setUnicodeDisplay, unicodeAutoInput, setUnicodeAutoInput,
  onOpenKeybindings, onClose,
}) {
  const maxMemory = limits?.maxMemoryMb || 8192;
  const maxTimeout = limits?.maxTimeoutSec || 3600;
  const maxDisk = limits?.maxDiskMb || 4096;
  const maxTraceStates = limits?.maxTraceStates || 5000;
  return (
    <div className="options-bar">
      <label>プリセット
        <select
          className="preset-select"
          value=""
          onChange={(e) => { onPreset(e.target.value); e.target.value = ''; }}
        >
          <option value="">選択…</option>
          <option value="standard">標準</option>
          <option value="large-bfs">大規模 BFS（8M 規模）</option>
          <option value="simulation">Simulation 10,000</option>
          <option value="deep-dfs">DFS 深さ 50</option>
          <option value="apalache">Apalache（有界・長さ 10）</option>
        </select>
      </label>
      <label>検証エンジン
        <select value={backend} onChange={(e) => setBackend(e.target.value)}>
          <option value="tlc">TLC（明示的状態探索）</option>
          <option value="apalache">Apalache（有界シンボリック）</option>
        </select>
      </label>
      {backend === 'apalache' && (
        <>
          <label>計算長
            <input type="number" min="1" max="1000" value={apalacheLength} onChange={(e) => setApalacheLength(Number(e.target.value))} />
          </label>
          <span className="options-limit-note" title="Apalache は CONSTANT / VARIABLE に @type 注釈が必要です">
            @type 注釈が必要 · 指定長までの有界検査
            {apalacheInfo && !apalacheInfo.ok ? ' · イメージ未取得: npm run apalache:pull' : ''}
          </span>
        </>
      )}
      {backend === 'tlc' && <label>探索モード
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="bfs">BFS（全状態探索）</option>
          <option value="simulate">Simulation（ランダム）</option>
          <option value="dfs">DFS（指定深さまで）</option>
        </select>
      </label>}

      {backend === 'tlc' && mode === 'simulate' && (
        <>
          <label>深さ
            <input type="number" min="1" max="100000" value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
          </label>
          <label>試行回数
            <input type="number" min="1" max="100000" value={simulations} onChange={(e) => setSimulations(Number(e.target.value))} />
          </label>
          <label>seed
            <input className="narrow" type="number" value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="random" />
          </label>
        </>
      )}

      {backend === 'tlc' && mode === 'dfs' && (
        <label>探索深さ
          <input type="number" min="1" max="1000" value={dfidDepth} onChange={(e) => setDfidDepth(Number(e.target.value))} />
        </label>
      )}

      {backend === 'tlc' && (
        <>
          <label>カバレッジ (分)
            <input type="number" min="0" max="60" value={coverageMin} onChange={(e) => setCoverageMin(Number(e.target.value))} />
          </label>
          <label>maxSetSize
            <input className="narrow" type="number" min="0" value={maxSetSize} onChange={(e) => setMaxSetSize(Number(e.target.value))} />
          </label>
        </>
      )}
      <label title={`1 実行あたりの runtime/ 使用量。上限 ${maxDisk}MB、超過時は TLC を停止します`}>
        ディスク上限 (MB)
        <input
          type="number"
          min="16"
          max={maxDisk}
          step="256"
          value={diskMb}
          onChange={(e) => setDiskMb(Number(e.target.value))}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={checkDeadlock} onChange={(e) => setCheckDeadlock(e.target.checked)} />
        デッドロック検査
      </label>
      {backend === 'tlc' && (
        <>
          <label className="check">
            <input type="checkbox" checked={continueOnViolation} onChange={(e) => setContinueOnViolation(e.target.checked)} />
            違反後も継続
          </label>
          <label className="check">
            <input type="checkbox" checked={diffTrace} onChange={(e) => setDiffTrace(e.target.checked)} />
            差分トレース
          </label>
          <label className="check" title="BFS 実行時に状態グラフ（DOT）を生成します">
            <input type="checkbox" checked={dumpGraph} onChange={(e) => setDumpGraph(e.target.checked)} disabled={mode !== 'bfs'} />
            状態グラフを生成
          </label>
        </>
      )}
      <label className="check" title="Ctrl-n がブラウザに奪われる場合は Alt-n / Alt-p を使用してください">
        <input type="checkbox" checked={emacsMode} onChange={(e) => setEmacsMode(e.target.checked)} />
        Emacs キーバインド
      </label>
      <label className="check" title="\/ などを ∨ と表示します（文書の内容は ASCII のまま）">
        <input type="checkbox" checked={unicodeDisplay} onChange={(e) => setUnicodeDisplay(e.target.checked)} />
        Unicode表示
      </label>
      <label className="check" title="演算子の後ろに空白や区切りを入力すると Unicode 記号に変換します">
        <input type="checkbox" checked={unicodeAutoInput} onChange={(e) => setUnicodeAutoInput(e.target.checked)} />
        Unicode自動入力
      </label>
      <span className="options-limit-note" title="サーバー / コンテナ側の上限">
        上限: heap {maxMemory}MB · timeout {maxTimeout}s · disk {maxDisk}MB · trace {maxTraceStates.toLocaleString()} 状態
      </span>
      <div className="spacer" />
      <button className="tool" onClick={onOpenKeybindings}>キーバインド設定…</button>
      <button className="tool" onClick={onClose}>閉じる</button>
    </div>
  );
}

function buildTrace(result) {
  if (!result) return null;
  if (result.traceData?.states?.length) {
    const states = result.traceData.states.map((s) => ({ index: s.index, variables: s.variables || [] }));
    const byIndex = new Map(states.map((s) => [s.index, s]));
    const transitions = (result.traceData.transitions || []).map((t) => {
      const fromState = byIndex.get(t.from);
      const toState = byIndex.get(t.to);
      return {
        ...t,
        changes: diffVariables(fromState, toState),
      };
    });
    return {
      states,
      transitions,
      raw: false,
      summarized: Boolean(result.traceData.summarized),
      totalStates: result.traceData.totalStates ?? states.length,
      omittedStates: result.traceData.omittedStates ?? 0,
    };
  }
  if (result.trace?.length) {
    const states = result.trace.map((s) => ({
      index: s.index,
      variables: s.variables || [],
      lines: s.lines || [],
      action: s.action || null,
    }));
    const summary = result.traceSummary || {};
    const transitions = states.slice(1).flatMap((s, i) => {
      const previous = states[i];
      if (summary.summarized && s.index !== previous.index + 1) return [];
      return [{
        from: previous.index,
        to: s.index,
        ...(s.action || {}),
        changes: diffVariables(previous, s),
      }];
    });
    return {
      states,
      transitions,
      raw: true,
      summarized: Boolean(summary.summarized),
      totalStates: summary.totalStates ?? states.length,
      omittedStates: summary.omittedStates ?? 0,
    };
  }
  return null;
}

function diffVariables(fromState, toState) {
  if (!toState) return [];
  const before = new Map((fromState?.variables || []).map((v) => [v.name, v.value]));
  const after = new Map((toState.variables || []).map((v) => [v.name, v.value]));
  const names = [...new Set([...before.keys(), ...after.keys()])];
  return names
    .filter((name) => before.get(name) !== after.get(name))
    .map((name) => ({ name, from: before.get(name) ?? '—', to: after.get(name) ?? '—' }));
}

function actionLabelOf(transition) {
  if (transition?.name) {
    return `${transition.name}${transition.parameters?.length ? `(${transition.parameters.join(', ')})` : ''}`;
  }
  return transition?.raw || transition?.process || null;
}

function GraphPanel({ result }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const dot = result?.graph || '';

  useEffect(() => {
    let cancelled = false;
    setSvg('');
    setError('');
    if (!dot) return;
    (async () => {
      try {
        const { instance } = await import('@viz-js/viz');
        const viz = await instance();
        const output = viz.renderString(dot, { format: 'svg' });
        if (!cancelled) setSvg(output);
      } catch (err) {
        if (!cancelled) setError(String(err?.message || err));
      }
    })();
    return () => { cancelled = true; };
  }, [dot]);

  if (!result) {
    return (
      <div className="empty-state">
        <div className="empty-icon info">◇</div>
        <p>状態グラフはありません</p>
        <small>「⚙ オプション」で「状態グラフを生成」を有効にして BFS で実行してください。</small>
      </div>
    );
  }
  if (!dot) {
    return (
      <div className="empty-state">
        <div className="empty-icon info">◇</div>
        <p>状態グラフは生成されていません</p>
        <small>{result.graphError || '「⚙ オプション」で「状態グラフを生成」を有効にして BFS で実行してください。'}</small>
      </div>
    );
  }
  return (
    <div className="graph-panel">
      <div className="graph-head">
        <span>状態グラフ（DOT / Graphviz）</span>
        <span>{dot.length.toLocaleString()} bytes</span>
      </div>
      {error && <div className="graph-error">描画に失敗しました: {error}</div>}
      {!error && !svg && <div className="graph-loading">Graphviz で描画中…</div>}
      {!error && svg && (
        <div className="graph-canvas">
          <img className="graph-image" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt="TLC 状態グラフ" />
        </div>
      )}
    </div>
  );
}

function TracePanel({ result, traceIndex, setTraceIndex, onJumpAction, onJumpTranslated, runMeta, onExport }) {
  const [changedOnly, setChangedOnly] = useState(false);
  const [actionFilter, setActionFilter] = useState('');
  const trace = buildTrace(result);
  if (!trace) {
    return (
      <div className="empty-state">
        <div className="empty-icon info">⇄</div>
        <p>反例トレースはありません</p>
        <small>
          不変条件違反やデッドロックが見つかると、ここで状態を前後に移動しながら変数の差分を確認できます。
          実行すると自動的に記録されます。
        </small>
      </div>
    );
  }

  const total = trace.states.length;
  const currentIndex = Math.min(Math.max(traceIndex ?? total, 1), total);
  const current = trace.states[currentIndex - 1];
  const previous = currentIndex > 1 ? trace.states[currentIndex - 2] : null;
  const transition = trace.transitions.find((t) => t.to === current.index)
    || (trace.raw ? current.action : null);
  const changes = transition?.changes || diffVariables(previous, current);
  const changedNames = new Set(changes.map((c) => c.name));
  const currentVars = new Map((current.variables || []).map((v) => [v.name, v.value]));
  const previousVars = new Map((previous?.variables || []).map((v) => [v.name, v.value]));
  const names = [...new Set([...previousVars.keys(), ...currentVars.keys()])];
  const shownNames = changedOnly && previous ? names.filter((name) => changedNames.has(name)) : names;

  const go = (i) => setTraceIndex(Math.min(total, Math.max(1, i)));
  const goToState = (index) => {
    const position = trace.states.findIndex((s) => s.index === index);
    if (position >= 0) go(position + 1);
  };
  const actionLabel = actionLabelOf(transition);
  const actionNames = [...new Set(trace.transitions.map(actionLabelOf).filter(Boolean))];
  const visibleTransitions = actionFilter
    ? trace.transitions.filter((t) => actionLabelOf(t) === actionFilter)
    : trace.transitions;

  return (
    <div
      className="trace-panel"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(currentIndex - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(currentIndex + 1); }
      }}
    >
      <div className="trace-nav">
        <button onClick={() => go(1)} disabled={currentIndex <= 1} title="最初">«</button>
        <button onClick={() => go(currentIndex - 1)} disabled={currentIndex <= 1} title="前へ">‹</button>
        <span className="trace-pos">State {current.index} / {total}</span>
        <button onClick={() => go(currentIndex + 1)} disabled={currentIndex >= total} title="次へ">›</button>
        <button onClick={() => go(total)} disabled={currentIndex >= total} title="最後">»</button>
        <input
          className="trace-range"
          type="range"
          min="1"
          max={total}
          value={currentIndex}
          onChange={(e) => go(Number(e.target.value))}
        />
        <button className="tool" onClick={onExport} title="トレースを JSON で保存">JSON</button>
      </div>

      {runMeta?.fromHistory && (
        <div className="trace-history-note">
          履歴の実行結果を表示中: {runMeta.label}
          {runMeta.hash && <span className="trace-hash"> #{shortHash(runMeta.hash, 10)}</span>}
        </div>
      )}

      {trace.summarized && (
        <div className="trace-summary">
          大きいトレースのため {trace.states.length.toLocaleString()} / {trace.totalStates.toLocaleString()} 状態を表示
          （{trace.omittedStates.toLocaleString()} 状態を省略）
        </div>
      )}

      {actionLabel && (
        <div className="trace-action">
          <span className="trace-action-label">アクション</span>
          <button className="action-link" onClick={() => onJumpAction(transition)} title="定義へ移動">
            {actionLabel}
          </button>
          <button
            className="tool action-tla"
            onClick={() => onJumpTranslated(transition)}
            disabled={!Number.isFinite(transition?.line)}
            title="生成 TLA+ の該当行へ移動"
          >
            TLA+{Number.isFinite(transition?.line) ? ` L${transition.line}` : ''}
          </button>
          {transition?.module && <span className="trace-module">{transition.module}</span>}
        </div>
      )}

      <div className="trace-vars">
        <div className="trace-vars-head">
          <span>変数</span>
          <span>値</span>
          <label className="trace-filter" title="前の状態から値が変わった変数だけを表示">
            <input type="checkbox" checked={changedOnly} onChange={(e) => setChangedOnly(e.target.checked)} />
            変更のみ
          </label>
        </div>
        {names.length === 0 && <div className="trace-empty">変数情報を解析できませんでした</div>}
        {names.length > 0 && shownNames.length === 0 && (
          <div className="trace-empty">この遷移で変化した変数はありません</div>
        )}
        {shownNames.map((name) => {
          const value = currentVars.get(name) ?? '—';
          const changed = previousVars.size > 0 && previousVars.get(name) !== value;
          return (
            <div key={name} className={`trace-var ${changed ? 'changed' : ''}`}>
              <span className="var-name">{name}</span>
              <pre className="var-value">{value}</pre>
              {changed && <span className="var-diff">変更</span>}
            </div>
          );
        })}
      </div>

      <div className="trace-transitions">
        <div className="trace-section-head">
          <span>状態遷移</span>
          <span className="trace-section-tools">
            {actionNames.length > 1 && (
              <select
                className="trans-filter"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                title="アクションで絞り込み"
              >
                <option value="">すべてのアクション</option>
                {actionNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            )}
            <span>{visibleTransitions.length} / {trace.transitions.length} 件</span>
          </span>
        </div>
        {trace.transitions.length === 0 ? (
          <div className="trace-empty">遷移情報はありません（初期状態のみ）</div>
        ) : visibleTransitions.length === 0 ? (
          <div className="trace-empty">一致する遷移はありません</div>
        ) : (
          <div className="transition-list">
            {visibleTransitions.map((t, i) => (
              <button
                key={`${t.from}-${t.to}-${i}`}
                className={`transition-item ${t.to === current.index ? 'active' : ''}`}
                onClick={() => goToState(t.to)}
              >
                <span className="trans-index">{t.from} → {t.to}</span>
                <span className="trans-action">{actionLabelOf(t) || '—'}</span>
                <span className="trans-changed">
                  {t.changes?.length ? `${t.changes.length} 変数` : '変更なし'}
                </span>
                <span className="trans-vars">{t.changes?.map((c) => c.name).join(', ')}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="trace-steps">
        <span className="trace-steps-label">状態:</span>
        {trace.states.map((s, i) => (
          <button
            key={s.index}
            className={`step-pill ${i + 1 === currentIndex ? 'active' : ''}`}
            onClick={() => go(i + 1)}
          >
            {s.index}
          </button>
        ))}
      </div>

      {trace.raw && current.lines?.length > 0 && (
        <details className="trace-raw">
          <summary>生の状態</summary>
          <pre>{current.lines.join('\n')}</pre>
        </details>
      )}
      <div className="trace-hint">
        ← / → キーでも移動できます。アクション名で定義、TLA+ ボタンで生成 TLA+ の該当行へ移動します。
      </div>
    </div>
  );
}

function ModelPanel({
  cfgFiles, cfgFile, model, warnings, onSelectCfg, onSave, onCreate, onOpenText,
  evalExpr, setEvalExpr, evalBusy, evalResult, onEvaluate,
}) {
  const [draft, setDraft] = useState(() => model);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(parseConfig(cfgFile?.content || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfgFile?.content, cfgFile?.id]);

  if (!cfgFile || !draft) {
    return (
      <div className="empty-state">
        <div className="empty-icon info">⚙</div>
        <p>設定ファイル（.cfg）がありません</p>
        <small>モデルを定義すると TLC で検証できます。</small>
        <button className="primary" style={{ marginTop: 12 }} onClick={onCreate}>model.cfg を作成</button>
      </div>
    );
  }

  const update = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };
  const specMode = draft.specification?.trim() ? 'spec' : 'initnext';
  const shownWarnings = validateConfig(draft);

  return (
    <div className="model-panel">
      <div className="model-head">
        <label>設定ファイル
          <select value={cfgFile.id} onChange={(e) => onSelectCfg(e.target.value)}>
            {cfgFiles.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <div className="spacer" />
        <button className="tool" onClick={onOpenText}>テキストで開く</button>
        <button className="tool" onClick={() => { setDraft(parseConfig(cfgFile.content)); setDirty(false); }} disabled={!dirty}>元に戻す</button>
        <button className="primary" onClick={() => { onSave(draft); setDirty(false); }} disabled={!dirty}>適用</button>
      </div>

      {shownWarnings.length > 0 && (
        <div className="model-warnings">
          {shownWarnings.map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>
      )}

      <div className="model-section">
        <h3>仕様の指定</h3>
        <div className="radio-row">
          <label><input type="radio" checked={specMode === 'spec'} onChange={() => update({ specification: draft.specification || 'Spec', init: '', next: '' })} /> SPECIFICATION</label>
          <label><input type="radio" checked={specMode === 'initnext'} onChange={() => update({ specification: '', init: draft.init || 'Init', next: draft.next || 'Next' })} /> INIT / NEXT</label>
        </div>
        {specMode === 'spec' ? (
          <label className="field">SPECIFICATION
            <input value={draft.specification} onChange={(e) => update({ specification: e.target.value })} placeholder="Spec" />
          </label>
        ) : (
          <div className="field-row">
            <label className="field">INIT
              <input value={draft.init} onChange={(e) => update({ init: e.target.value })} placeholder="Init" />
            </label>
            <label className="field">NEXT
              <input value={draft.next} onChange={(e) => update({ next: e.target.value })} placeholder="Next" />
            </label>
          </div>
        )}
      </div>

      <div className="model-section">
        <h3>定数</h3>
        {draft.constants.length === 0 && <div className="model-empty">定数はありません</div>}
        {draft.constants.map((c, i) => (
          <div className="const-row" key={i}>
            <input
              value={c.name}
              placeholder="名前"
              onChange={(e) => update({ constants: draft.constants.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
            />
            <span className="eq">=</span>
            <input
              className="const-value"
              value={c.value}
              placeholder="値（例: 3, {1, 2}, &quot;a&quot;）"
              onChange={(e) => update({ constants: draft.constants.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}
            />
            <button className="tool" onClick={() => update({ constants: draft.constants.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        <button className="tool" onClick={() => update({ constants: [...draft.constants, { name: '', value: '' }] })}>＋ 定数を追加</button>
      </div>

      <div className="model-section">
        <h3>不変条件</h3>
        <textarea
          rows={Math.max(2, draft.invariants.length + 1)}
          value={draft.invariants.join('\n')}
          placeholder="Invariant"
          onChange={(e) => update({ invariants: e.target.value.split('\n') })}
        />
        <h3>プロパティ</h3>
        <textarea
          rows={Math.max(2, draft.properties.length + 1)}
          value={draft.properties.join('\n')}
          placeholder="Property"
          onChange={(e) => update({ properties: e.target.value.split('\n') })}
        />
      </div>

      <div className="model-section">
        <h3>詳細</h3>
        <div className="field-row">
          <label className="field">SYMMETRY
            <input value={draft.symmetry} onChange={(e) => update({ symmetry: e.target.value })} />
          </label>
          <label className="field">CONSTRAINT
            <input value={draft.constraint} onChange={(e) => update({ constraint: e.target.value })} />
          </label>
        </div>
        <label className="field">CHECK_DEADLOCK
          <select
            value={draft.checkDeadlock === false ? 'false' : draft.checkDeadlock === true ? 'true' : 'default'}
            onChange={(e) => update({ checkDeadlock: e.target.value === 'default' ? null : e.target.value === 'true' })}
          >
            <option value="default">既定（検査する）</option>
            <option value="true">TRUE</option>
            <option value="false">FALSE（検査しない）</option>
          </select>
        </label>
      </div>

      <div className="model-section">
        <h3>式を評価</h3>
        <div className="eval-row">
          <input
            className="eval-input"
            value={evalExpr}
            placeholder="例: Cardinality({1, 2, 3})"
            onChange={(e) => setEvalExpr(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEvaluate(); } }}
          />
          <button className="primary" onClick={onEvaluate} disabled={evalBusy || !evalExpr.trim()}>
            {evalBusy ? '評価中…' : '評価'}
          </button>
        </div>
        {evalResult && (
          <div className={`eval-result ${evalResult.ok ? 'ok' : 'err'}`}>
            <pre>{evalResult.ok ? evalResult.value : evalResult.error}</pre>
          </div>
        )}
        <div className="model-note">TLC の初期状態で評価します。定数に加えて状態変数も参照できます。</div>
      </div>

      <div className="model-note">
        フォーム編集ではコメントと未知の設定行は保持されません。詳細な設定は「テキストで開く」を利用してください。
      </div>
    </div>
  );
}

function RunComparison({ runs, onClear }) {
  if (runs.length !== 2) return null;
  const [a, b] = runs;
  const value = (run, getter) => {
    const v = getter(run);
    return v == null || v === '' ? '—' : String(v);
  };
  const outcomeOf = (run) => run.result?.outcome?.label || (run.result?.ok ? '成功' : '失敗');
  const envOf = (run) => {
    const e = run.environment;
    if (!e) return '—';
    return [
      e.engine || null,
      e.tlaTools?.implementation || e.tlaTools,
      e.tlc,
      e.dockerImage,
      e.rootless == null ? null : (e.rootless ? 'rootless' : 'rootful'),
      e.jarHash ? `jar ${shortHash(e.jarHash, 8)}` : null,
    ].filter(Boolean).join(' · ') || '—';
  };
  const hash = (run) => run.snapshotHash || computeSnapshotHash(run);
  const rows = [
    ['実行時刻', new Date(a.at).toLocaleString(), new Date(b.at).toLocaleString()],
    ['判定', outcomeOf(a), outcomeOf(b)],
    ['生成状態', value(a, (r) => r.result?.stats?.generated), value(b, (r) => r.result?.stats?.generated)],
    ['到達状態', value(a, (r) => r.result?.stats?.distinct), value(b, (r) => r.result?.stats?.distinct)],
    ['探索深さ', value(a, (r) => r.result?.stats?.depth), value(b, (r) => r.result?.stats?.depth)],
    ['時間', value(a, (r) => r.result?.stats?.seconds != null ? `${r.result.stats.seconds}s` : null), value(b, (r) => r.result?.stats?.seconds != null ? `${r.result.stats.seconds}s` : null)],
    ['モード', value(a, (r) => r.options?.mode), value(b, (r) => r.options?.mode)],
    ['スナップショット', `#${shortHash(hash(a))}`, `#${shortHash(hash(b))}`],
    ['環境', envOf(a), envOf(b)],
  ];
  const optionDiffs = diffOptions(a.options, b.options);
  const fileDiffs = diffFileNames(a.files, b.files);
  const fmt = (v) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
  const filesChanged = fileDiffs.added.length + fileDiffs.removed.length + fileDiffs.changed.length > 0;

  return (
    <div className="run-compare">
      <div className="compare-head">
        <span>実行の比較</span>
        <span className="compare-hash">
          {hash(a) === hash(b) ? '同一スナップショット' : 'スナップショットが異なります'}
        </span>
        <div className="spacer" />
        <button className="tool" onClick={onClear}>解除</button>
      </div>
      <div className="compare-titles">
        <span>{a.label}</span>
        <span>{b.label}</span>
      </div>
      <table className="compare-table">
        <tbody>
          {rows.map(([label, left, right]) => (
            <tr key={label} className={left !== right ? 'diff' : ''}>
              <th>{label}</th>
              <td>{left}</td>
              <td>{right}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(optionDiffs.length > 0 || filesChanged) && (
        <div className="compare-diffs">
          {optionDiffs.length > 0 && (
            <>
              <b>オプション差分</b>
              <ul>
                {optionDiffs.map((d) => (
                  <li key={d.key}>
                    <code>{d.label}</code>: {fmt(d.a)} → {fmt(d.b)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {filesChanged && (
            <>
              <b>ファイル差分</b>
              <ul>
                {fileDiffs.changed.length > 0 && <li>変更: {fileDiffs.changed.join(', ')}</li>}
                {fileDiffs.added.length > 0 && <li>追加: {fileDiffs.added.join(', ')}</li>}
                {fileDiffs.removed.length > 0 && <li>削除: {fileDiffs.removed.join(', ')}</li>}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function HistoryPanel({
  runs, selected, compareIds, compareRuns, onShow, onRerun, onRestore, onDelete,
  onClear, onExport, onImport, onToggleCompare, onClearCompare,
}) {
  const fileInputRef = useRef(null);
  return (
    <div className="history-panel">
      <div className="history-head">
        <span>実行履歴（最大 20 件）</span>
        <div className="spacer" />
        <button className="tool" onClick={() => fileInputRef.current?.click()}>インポート</button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImport(file);
            e.target.value = '';
          }}
        />
        <button className="tool" onClick={onClear} disabled={runs.length === 0}>すべて削除</button>
      </div>

      <RunComparison runs={compareRuns} onClear={onClearCompare} />

      {runs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon info">◷</div>
          <p>実行履歴はありません</p>
          <small>検証を実行すると、結果・反例・ログ・構成がブラウザ内（IndexedDB）に保存されます。</small>
        </div>
      ) : (
        runs.map((run) => (
          <div key={run.id} className={`history-item ${selected?.id === run.id ? 'active' : ''}`}>
            <label className="compare-pick" title="比較に追加（2 件まで）">
              <input
                type="checkbox"
                checked={compareIds.includes(run.id)}
                onChange={() => onToggleCompare(run)}
              />
            </label>
            <button className="history-main" onClick={() => onShow(run)}>
              <span className={`hist-status ${run.result?.ok ? 'ok' : 'err'}`}>{run.result?.ok ? '✓' : '✕'}</span>
              <span className="hist-label">{run.label}</span>
              <span className="hist-meta">
                {new Date(run.at).toLocaleString()} · {run.result?.stats?.distinct ?? '—'} states
              </span>
              {run.snapshotHash && (
                <span className="hist-hash" title={`スナップショット ${run.snapshotHash}`}>
                  #{shortHash(run.snapshotHash, 8)}
                </span>
              )}
              {run.environment?.dockerImage && (
                <span
                  className="history-env"
                  title={JSON.stringify(run.environment, null, 2)}
                >
                  {run.environment.engine === 'podman' ? 'podman · ' : ''}
                  {run.environment.rootless ? 'rootless' : 'rootful'}
                </span>
              )}
            </button>
            <span className="history-actions">
              <button onClick={() => onShow(run)}>結果</button>
              <button onClick={() => onRerun(run)} title="同じ構成で再実行">再実行</button>
              <button onClick={() => onRestore(run)}>復元</button>
              <button onClick={() => onExport(run)}>JSON</button>
              <button onClick={() => onDelete(run)}>×</button>
            </span>
          </div>
        ))
      )}
    </div>
  );
}

function ReplModal({ options, onClose, initialInput = '', onOpenCourse = null }) {
  const [sessionId, setSessionId] = useState(null);
  const [output, setOutput] = useState('');
  const [input, setInput] = useState(initialInput || '');
  const [alive, setAlive] = useState(true);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const sessionRef = useRef(null);
  const outputRef = useRef(null);
  const inputRef = useRef(null);

  const closeSession = async () => {
    const id = sessionRef.current;
    sessionRef.current = null;
    if (id) {
      try {
        await fetch('/api/repl/close', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id }),
          keepalive: true,
        });
      } catch { /* ignore */ }
    }
    onClose();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/repl/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ options }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (cancelled) {
          fetch('/api/repl/close', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: data.sessionId }),
            keepalive: true,
          }).catch(() => {});
          return;
        }
        sessionRef.current = data.sessionId;
        setSessionId(data.sessionId);
        setStarting(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      } catch (err) {
        if (!cancelled) {
          setError(String(err?.message || err));
          setStarting(false);
          setAlive(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      const id = sessionRef.current;
      sessionRef.current = null;
      if (id) {
        fetch('/api/repl/close', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id }),
          keepalive: true,
        }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sessionId) return undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/repl/poll?sessionId=${encodeURIComponent(sessionId)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!stopped && data.ok) {
          if (data.missing) {
            setAlive(false);
            return;
          }
          setOutput(data.output || '');
          setAlive(Boolean(data.alive));
        }
      } catch { /* retry */ }
    };
    poll();
    const timer = setInterval(poll, 350);
    return () => { stopped = true; clearInterval(timer); };
  }, [sessionId]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [output]);

  const send = async (value) => {
    const text = value ?? input;
    if (!sessionId || !alive || !text.trim()) return;
    setError('');
    try {
      const res = await fetch('/api/repl/input', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, input: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (value == null) setInput('');
    } catch (err) {
      setError(String(err?.message || err));
    }
  };

  return (
    <div className="modal-backdrop repl-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSession(); }}>
      <div className="repl-modal" role="dialog" aria-modal="true" aria-label="TLA+ REPL">
        <div className="about-head">
          <div>
            <h2>TLA+ REPL</h2>
            <p>定数レベルの TLA+ 式を対話的に評価します（現在の仕様は読み込みません）</p>
          </div>
          <button className="about-close" onClick={closeSession} title="閉じる">×</button>
        </div>
        <div className="repl-status">
          <span className={`repl-badge ${starting ? 'starting' : alive ? 'alive' : 'ended'}`}>
            {starting ? '起動中…' : alive ? '接続中' : '終了'}
          </span>
          <span className="repl-hint">式を入力して Enter で評価</span>
          {onOpenCourse && (
            <button className="tool repl-course-link" onClick={onOpenCourse} title="REPL の基礎演習を開く">
              基礎演習
            </button>
          )}
        </div>
        {error && <div className="repl-error">{error}</div>}
        <pre className="repl-output" ref={outputRef}>{output || (starting ? 'REPL を起動しています…' : '')}</pre>
        <form className="repl-form" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <span className="repl-prompt">(tla+)</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="例: 1 + 2  /  {1, 2} \cup {3}"
            disabled={!alive || starting}
            aria-label="REPL 入力"
          />
          <button className="primary" type="submit" disabled={!alive || starting || !input.trim()}>実行</button>
        </form>
        <div className="repl-examples">
          <span>例:</span>
          {['1 + 2', '2 * (3 + 4)', '\A x \in {1, 2} : x > 0'].map((expr) => (
            <button key={expr} className="tool" onClick={() => send(expr)} disabled={!alive || starting}>{expr}</button>
          ))}
        </div>
        <div className="repl-note">計算結果は TLC の REPL が返します。終了は右上の × または背景クリックで行います。</div>
      </div>
    </div>
  );
}

function DebuggerModal({ payload, onClose }) {
  const [sessionId, setSessionId] = useState(null);
  const [stateData, setStateData] = useState(null);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const sessionRef = useRef(null);
  const sinceRef = useRef(-1);
  const pollBusyRef = useRef(false);
  const outputRef = useRef(null);

  const closeSession = async () => {
    const id = sessionRef.current;
    sessionRef.current = null;
    if (id) {
      try {
        await fetch('/api/debug/command', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id, action: 'close' }),
          keepalive: true,
        });
      } catch { /* ignore */ }
    }
    onClose();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!payload?.main) throw new Error('検証対象の .tla ファイルがありません');
        const res = await fetch('/api/debug/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (cancelled) {
          fetch('/api/debug/command', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: data.sessionId, action: 'close' }),
            keepalive: true,
          }).catch(() => {});
          return;
        }
        sessionRef.current = data.sessionId;
        setSessionId(data.sessionId);
        setStarting(false);
      } catch (err) {
        if (!cancelled) {
          setError(String(err?.message || err));
          setStarting(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      const id = sessionRef.current;
      sessionRef.current = null;
      if (id) {
        fetch('/api/debug/command', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id, action: 'close' }),
          keepalive: true,
        }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sessionId) return undefined;
    let stopped = false;
    const poll = async () => {
      if (pollBusyRef.current) return;
      pollBusyRef.current = true;
      try {
        const res = await fetch(`/api/debug/state?sessionId=${encodeURIComponent(sessionId)}&since=${sinceRef.current}`);
        if (res.status === 404) {
          stopped = true;
          setStateData((prev) => ({ ...(prev || {}), alive: false, terminated: true, stopped: false }));
          return;
        }
        const data = await res.json();
        if (!stopped && data.ok && !data.unchanged) {
          sinceRef.current = data.revision;
          setStateData(data);
        }
      } catch { /* retry */ }
      finally { pollBusyRef.current = false; }
    };
    poll();
    const timer = setInterval(poll, 300);
    return () => { stopped = true; clearInterval(timer); };
  }, [sessionId]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [stateData?.output]);

  const runAction = async (action) => {
    if (!sessionId || actionBusy) return;
    if (action === 'close') { await closeSession(); return; }
    setActionBusy(true);
    setError('');
    try {
      const res = await fetch('/api/debug/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      sinceRef.current = data.revision ?? sinceRef.current;
      setStateData((prev) => ({ ...(prev || {}), ...data }));
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setActionBusy(false);
    }
  };

  const statusText = starting
    ? '起動中…'
    : error && !stateData
      ? '起動失敗'
      : !stateData
        ? '接続中…'
        : (stateData.terminated || !stateData.alive)
          ? '終了'
          : stateData.stopped ? '停止中' : '実行中';
  const canStep = Boolean(stateData?.alive && stateData?.stopped);
  const location = stateData?.location;

  return (
    <div className="modal-backdrop debug-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSession(); }}>
      <div className="debug-modal" role="dialog" aria-modal="true" aria-label="TLC デバッガー">
        <div className="about-head">
          <div>
            <h2>TLC デバッガー</h2>
            <p>状態空間探索を一時停止し、状態変数とトレースを確認しながらステップ実行します</p>
          </div>
          <button className="about-close" onClick={closeSession} title="終了">×</button>
        </div>

        <div className="debug-toolbar">
          <span className={`debug-status ${stateData?.terminated || (error && !stateData) ? 'ended' : canStep ? 'stopped' : 'running'}`}>
            {statusText}
          </span>
          <button className="tool" onClick={() => runAction('continue')} disabled={!canStep || actionBusy} title="次の停止点まで実行">続行</button>
          <button className="tool" onClick={() => runAction('next')} disabled={!canStep || actionBusy} title="次の状態へステップ">次へ</button>
          <button className="tool" onClick={() => runAction('stepIn')} disabled={!canStep || actionBusy} title="式の内部へステップイン">ステップイン</button>
          <button className="tool" onClick={() => runAction('stepOut')} disabled={!canStep || actionBusy} title="現在の式からステップアウト">ステップアウト</button>
          <div className="spacer" />
          <button className="danger" onClick={closeSession}>終了</button>
        </div>

        {error && <div className="debug-error">{error}</div>}
        {starting && <div className="debug-loading">TLC をデバッグモードで起動しています…</div>}

        {location && (
          <div className="debug-location">
            <span className="debug-location-label">現在位置</span>
            <b>{location.file || '—'}</b>
            <span>L{location.line ?? '—'}:{location.column ?? '—'}</span>
            <span className="debug-frame-name">{location.name}</span>
          </div>
        )}

        <div className="debug-body">
          <div className="debug-vars-pane">
            {(stateData?.scopes || []).length === 0 ? (
              <div className="debug-empty">{starting ? 'デバッガー起動中…' : '状態情報を取得するとここに表示されます'}</div>
            ) : (
              stateData.scopes.map((scope) => (
                <details key={scope.name} className="debug-scope" open={scope.name !== 'Constants'}>
                  <summary>{scope.name}<span>{scope.variables.length}</span></summary>
                  <div className="debug-vars">
                    {scope.variables.map((v, i) => (
                      <div key={`${v.name}-${i}`} className="debug-var">
                        <span className="debug-var-name">{v.name}</span>
                        <span className="debug-var-value">{v.value}</span>
                      </div>
                    ))}
                  </div>
                </details>
              ))
            )}
          </div>
          <div className="debug-output-pane">
            <div className="debug-output-head">TLC 出力</div>
            <pre className="debug-output" ref={outputRef}>{stateData?.output || ''}</pre>
          </div>
        </div>

        <div className="debug-note">
          デバッガーは TLC の <code>-debugger</code> を socket-proxy 経由のサンドボックス内で実行します。
          仕様の状態を確認したら「終了」でセッションを閉じてください。
        </div>
      </div>
    </div>
  );
}

function CourseModal({ running, progress, onLoad, onRun, onResetProgress, onOpenReplCourse, onOpenComparison, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const completedCount = COURSE.filter((item) => progress[item.key]?.completed).length;
  const nextItem = COURSE.find((item) => !progress[item.key]?.completed);
  const pct = COURSE.length > 0 ? Math.round((completedCount / COURSE.length) * 100) : 0;
  const glossary = [
    ['状態', '変数に具体的な値が入ったスナップショット。TLC は初期状態から遷移をたどります。'],
    ['不変条件', 'すべての到達可能な状態で常に成り立つべき条件。破れると反例になります。'],
    ['反例', '不変条件や性質が成り立たない具体的な実行トレース。状態を前後にたどって原因を確認できます。'],
    ['デッドロック', '実行可能な次の遷移がなく、システムが止まった状態。'],
    ['全状態探索（BFS）', '到達可能な状態をすべて探索する TLC の既定モード。終了時にエラーがなければ網羅的な結果です。'],
    ['Simulation', 'ランダムな実行を指定回数サンプリングするモード。全状態を網羅した証明ではありません。'],
    ['DFS', '指定した深さまで探索するモード。より深い反例を見逃す可能性があります。'],
    ['Apalache 有界検査', 'SMT ソルバーを使い、指定した計算長までの遷移を検査します。無制限の証明ではありません。'],
    ['完全性', '結果カードの「全状態探索」は網羅的、「Simulation」「DFS」「Apalache」は条件付きの結果です。'],
  ];

  return (
    <div className="modal-backdrop course-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="course-modal" role="dialog" aria-modal="true" aria-label="例題コース">
        <div className="about-head">
          <div>
            <h2>例題コース</h2>
            <p>TLA+ の教科書例題を読み込んで、結果を確認しながら順番に体験できます</p>
          </div>
          <button className="about-close" onClick={onClose} title="閉じる (Esc)">×</button>
        </div>

        <div className="course-toolbar">
          <span className="course-progress-text">完了 {completedCount} / {COURSE.length}</span>
          <div className="course-progress-bar" aria-label="コース進捗"><i style={{ width: `${pct}%` }} /></div>
          <div className="spacer" />
          {onOpenReplCourse && (
            <button className="tool" onClick={onOpenReplCourse} title="REPL で論理・集合・関数の基礎演習を行う">
              基礎演習（REPL）
            </button>
          )}
          {onOpenComparison && (
            <button className="tool" onClick={onOpenComparison} title="C / PlusCal / TLA+ の書き方を並べて確認">
              言語対比
            </button>
          )}
          <button className="tool" onClick={onResetProgress} disabled={running || completedCount === 0}>
            進捗をリセット
          </button>
        </div>

        {nextItem ? (
          <div className="course-next">
            <span>次のおすすめ</span>
            <b>{nextItem.chapter} {nextItem.title}</b>
            <span className="course-next-goal">{nextItem.goal}</span>
            <div className="spacer" />
            <button className="tool" onClick={() => onLoad(nextItem.key)} disabled={running}>読み込む</button>
            <button className="primary" onClick={() => onRun(nextItem.key)} disabled={running}>読み込んで実行</button>
          </div>
        ) : (
          <div className="course-next completed">
            <b>すべての例題を完了しました</b>
            <span className="course-next-goal">おめでとうございます。自由に仕様を編集して試してみてください。</span>
          </div>
        )}

        <div className="course-grid">
          {COURSE.map((item) => {
            const completed = Boolean(progress[item.key]?.completed);
            return (
              <div key={item.key} className={`course-card ${completed ? 'completed' : ''}`}>
                <div className="course-card-head">
                  <span className="course-chapter">{item.chapter}</span>
                  <span className="course-level">{item.level}</span>
                  {item.meta?.license && <span className="course-license" title="例題のライセンス">{item.meta.license}</span>}
                  <span className={`course-expected ${item.expected}`}>{courseExpectedLabel(item.expected)}</span>
                </div>
                <h3>{completed && <span className="course-check">✓</span>}{item.title}</h3>
                <p>{item.goal}</p>
                <div className="course-concepts">
                  {item.concepts.map((c) => <span key={c}>{c}</span>)}
                </div>
                {item.meta && (
                  <details className="course-meta">
                    <summary>出所・ライセンス・制約</summary>
                    <dl>
                      <dt>ライセンス</dt>
                      <dd>{item.meta.license}</dd>
                      <dt>出所</dt>
                      <dd>{provenanceLabel(item.meta.provenance)}{item.meta.provenanceNote ? ` — ${item.meta.provenanceNote}` : ''}</dd>
                      <dt>参考</dt>
                      <dd>{(item.meta.references || []).join(' / ')}</dd>
                      <dt>制約</dt>
                      <dd>{item.meta.limitations}</dd>
                    </dl>
                  </details>
                )}
                <div className="course-actions">
                  <span className={`course-state ${completed ? 'done' : ''}`}>{completed ? '✓ 完了' : '未完了'}</span>
                  <button className="tool" onClick={() => onLoad(item.key)} disabled={running}>読み込む</button>
                  <button className="primary" onClick={() => onRun(item.key)} disabled={running}>読み込んで実行</button>
                </div>
              </div>
            );
          })}
        </div>

        <details className="course-glossary">
          <summary>用語ミニ辞典</summary>
          <dl>
            {glossary.map(([term, desc]) => (
              <React.Fragment key={term}>
                <dt>{term}</dt>
                <dd>{desc}</dd>
              </React.Fragment>
            ))}
          </dl>
        </details>

        <div className="course-note">
          例題はすべて TLC で実行します。「読み込んで実行」は現在のエディタ内容を置き換えて検証します。
          期待される結果と一致すると進捗が保存されます。
        </div>
      </div>
    </div>
  );
}

function BatchModal({ files, jobs, setJobs, results, running, baseOptions, onRun, onCancel, onClose, onShow, onHistory }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !running) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, running]);

  const tlaFiles = files.filter((f) => f.name.endsWith('.tla'));
  const enabledCount = jobs.filter((j) => j.enabled).length;
  const statusOf = (job) => results[job.id]?.status || 'pending';
  const updateJob = (id, patch) => setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  const allEnabled = jobs.length > 0 && jobs.every((j) => j.enabled);
  const toggleAll = () => setJobs((prev) => prev.map((j) => ({ ...j, enabled: !allEnabled })));

  return (
    <div className="modal-backdrop batch-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !running) onClose(); }}>
      <div className="batch-modal" role="dialog" aria-modal="true" aria-label="バッチ検証">
        <div className="about-head">
          <div>
            <h2>バッチ検証</h2>
            <p>複数の設定ファイル・検証対象・オプションプロファイルをまとめて実行します</p>
          </div>
          <button className="about-close" onClick={onClose} disabled={running} title="閉じる (Esc)">×</button>
        </div>

        <div className="batch-toolbar">
          <label className="check">
            <input type="checkbox" checked={allEnabled} onChange={toggleAll} disabled={running || jobs.length === 0} />
            すべて選択
          </label>
          <span className="batch-base">
            基本設定: {baseOptions.backend === 'apalache' ? 'Apalache' : 'TLC'} · heap {baseOptions.memoryMb}MB · timeout {baseOptions.timeoutSec}s
          </span>
          <div className="spacer" />
          <button className="tool" onClick={onHistory} disabled={running}>履歴を開く</button>
        </div>

        {jobs.length === 0 ? (
          <div className="empty-state compact">
            <p>設定ファイル（.cfg）がありません</p>
            <small>モデルタブで設定ファイルを作成するとバッチ対象に表示されます。</small>
          </div>
        ) : (
          <div className="batch-table">
            <div className="batch-row batch-row-head">
              <span />
              <span>設定ファイル</span>
              <span>検証対象</span>
              <span>オプション</span>
              <span>結果</span>
              <span />
            </div>
            {jobs.map((job) => {
              const state = results[job.id];
              const status = statusOf(job);
              const result = state?.result;
              const summary = status === 'ok'
                ? `✓ ${result?.outcome?.label || '成功'}`
                : status === 'error'
                  ? `✕ ${result?.error || result?.outcome?.label || '失敗'}`
                  : status === 'running' ? '実行中…'
                    : status === 'skipped' ? 'スキップ'
                      : status === 'aborted' ? '中止' : '待機';
              return (
                <div key={job.id} className={`batch-row ${!job.enabled ? 'disabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={job.enabled}
                    disabled={running}
                    onChange={(e) => updateJob(job.id, { enabled: e.target.checked })}
                  />
                  <span className="batch-cfg" title={job.cfgName}>{job.cfgName}</span>
                  <select
                    value={job.mainId || ''}
                    disabled={running}
                    onChange={(e) => {
                      const target = tlaFiles.find((f) => f.id === e.target.value);
                      updateJob(job.id, { mainId: target?.id || null, mainName: target?.name || '' });
                    }}
                  >
                    {tlaFiles.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                  <select
                    value={job.profile}
                    disabled={running}
                    onChange={(e) => updateJob(job.id, { profile: e.target.value })}
                  >
                    {BATCH_PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  <span className={`batch-status ${status}`} title={summary}>{summary}</span>
                  <span className="batch-actions">
                    {state?.run && <button className="tool" onClick={() => onShow(state.run)} disabled={running}>結果</button>}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="batch-foot">
          <span>対象 {enabledCount} / {jobs.length} 件</span>
          <div className="spacer" />
          {running && <button className="danger" onClick={onCancel}>停止</button>}
          <button className="primary" onClick={onRun} disabled={running || jobs.length === 0 || enabledCount === 0}>
            {running ? '実行中…' : 'バッチ実行'}
          </button>
          <button className="tool" onClick={onClose} disabled={running}>閉じる</button>
        </div>
      </div>
    </div>
  );
}

function CommandPalette({ commands, onClose }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const filtered = commands.filter((cmd) => {
    if (cmd.disabled) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${cmd.group} ${cmd.label} ${cmd.hint || ''}`.toLowerCase().includes(q);
  });

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (active >= filtered.length) setActive(Math.max(0, filtered.length - 1));
  }, [filtered.length, active]);

  const execute = (cmd) => {
    if (!cmd) return;
    onClose();
    requestAnimationFrame(() => cmd.run());
  };

  return (
    <div className="modal-backdrop command-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="command-palette" role="dialog" aria-modal="true" aria-label="コマンドパレット">
        <input
          ref={inputRef}
          className="command-input"
          value={query}
          placeholder="コマンドを検索…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(filtered.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              execute(filtered[active]);
            }
          }}
        />
        <div className="command-list">
          {filtered.length === 0 && <div className="command-empty">一致するコマンドはありません</div>}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              className={`command-item ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => execute(cmd)}
            >
              <span className="command-group">{cmd.group}</span>
              <span className="command-label">{cmd.label}</span>
              {cmd.hint && <kbd className="command-hint">{cmd.hint}</kbd>}
            </button>
          ))}
        </div>
        <div className="command-foot">
          <span>↑↓ 選択</span><span>Enter 実行</span><span>Esc 閉じる</span>
        </div>
      </div>
    </div>
  );
}

function KeybindingsModal({ bindings, onChange, onReset, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="keybindings-modal" role="dialog" aria-modal="true" aria-label="キーバインド設定">
        <div className="about-head">
          <div>
            <h2>キーバインド</h2>
            <p>エディタにフォーカスがあるときに有効です</p>
          </div>
          <button className="about-close" onClick={onClose} title="閉じる (Esc)">×</button>
        </div>
        <div className="keybinding-grid">
          {KEYBINDING_COMMANDS.map((command) => (
            <label key={command.id} className="keybinding-row">
              <span>{command.label}</span>
              <select
                value={bindings[command.id]}
                onChange={(e) => onChange(command.id, e.target.value)}
              >
                {command.options.map((option) => (
                  <option key={option} value={option}>{formatKeySpec(option)}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="keybinding-note">
          コマンドパレットからいつでも実行できます。設定はこのブラウザに保存されます。
        </div>
        <div className="keybinding-actions">
          <button className="tool" onClick={onReset}>既定に戻す</button>
          <div className="spacer" />
          <button className="primary" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
}

function AboutModal({ info, health, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const v = info?.versions;
  const docker = info?.docker;
  const engineLabel = docker?.engine === 'podman' ? 'Podman' : 'Docker';
  const limits = info?.limits;
  const studio = v?.studio || '0.9.0';
  const tlaTools = v?.tlaTools;
  const rows = [
    ['TLA+ Pad', `v${studio}`],
    ['TLA+ Tools', tlaTools ? `${tlaTools.implementation} (${tlaTools.release})` : '—'],
    ['TLC build', v?.tlc || '—'],
    ['TLA+ jar build', tlaTools?.build || '—'],
    ['TLA+ git revision', tlaTools?.git || '—'],
    ['TLA+ jar SHA-256', tlaTools?.sha256 || '—'],
    ['Container engine', docker?.ok ? `${engineLabel}${docker.engineVersion ? ` ${docker.engineVersion}` : ''}` : '—'],
    ['Apalache', info?.apalache ? `${info.apalache.version}${info.apalache.ok ? ` (${info.apalache.id})` : '（未取得）'}` : '—'],
    [`${engineLabel} image`, docker?.image || '—'],
    [`${engineLabel} image ID`, docker?.id || '—'],
    ['Sandbox', docker?.ok ? docker.isolation : '利用不可'],
    ['Cgroup', docker?.cgroup ? `v${docker.cgroup.version} / ${docker.cgroup.driver}` : '—'],
    ['SBOM', v?.sbom ? `${v.sbom}（Release 添付）` : '—'],
    ['実行上限', limits
      ? `heap ${limits.maxMemoryMb}MB / timeout ${limits.maxTimeoutSec}s / disk ${limits.maxDiskMb}MB`
      : '—'],
    ['トレース上限', limits ? `${limits.maxTraceStates.toLocaleString()} 状態 / ${limits.traceFileMb}MB` : '—'],
    ['Server Node.js', info?.node || '—'],
    ['API', window.location.origin + '/api'],
  ];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="about-modal" role="dialog" aria-modal="true" aria-label="TLA+ Pad のバージョン情報">
        <div className="about-head">
          <div className="logo about-logo">TLA<span>+</span></div>
          <div>
            <h2>TLA+ Pad</h2>
            <p>PlusCal C-syntax / TLA+ ブラウザ IDE</p>
          </div>
          <button className="about-close" onClick={onClose} title="閉じる (Esc)">×</button>
        </div>

        <dl className="about-grid">
          {rows.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </React.Fragment>
          ))}
          <dt>状態</dt>
          <dd className={health === 'ok' ? 'ok' : 'err'}>
            {health === 'ok' ? `${engineLabel} サンドボックス稼働中` : `API / ${engineLabel} に接続できません`}
          </dd>
        </dl>

        <div className="about-section">
          <h3>アプリのショートカット</h3>
          <dl className="shortcut-grid">
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>Enter</kbd></dt><dd>検証実行（TLC）</dd>
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd></dt><dd>コマンドパレット</dd>
            <dt><kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>F</kbd></dt><dd>ドキュメント整形</dd>
            <dt><kbd>Ctrl</kbd> + <kbd>Space</kbd></dt><dd>コード補完を起動</dd>
            <dt><kbd>F12</kbd></dt><dd>定義へジャンプ</dd>
            <dt><kbd>Shift</kbd> + <kbd>F12</kbd></dt><dd>参照検索</dd>
            <dt><kbd>F2</kbd></dt><dd>シンボル名を変更</dd>
            <dt><kbd>Ctrl</kbd> + クリック</dt><dd>定義へジャンプ</dd>
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>/</kbd></dt><dd>コメント切替</dd>
            <dt><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>[</kbd></dt><dd>折りたたみ</dd>
            <dt><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>]</kbd></dt><dd>折りたたみ解除</dd>
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd></dt><dd>エディタ内検索</dd>
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>Z</kbd></dt><dd>元に戻す</dd>
            <dt><kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd></dt><dd>やり直し</dd>
            <dt><kbd>Tab</kbd></dt><dd>インデント</dd>
            <dt><kbd>Esc</kbd></dt><dd>補完・検索を閉じる</dd>
          </dl>
        </div>

        <div className="about-keys">
          <b>Emacs キーバインド</b>
          <span>Ctrl-p/n 移動 · Ctrl-k 行 kill · Ctrl-y yank · Ctrl-v ページ送り · Ctrl-a/e 行頭/行末 · Ctrl-w 範囲 kill · Ctrl-d/h 削除</span>
          <span>上下移動の代替: Alt-p / Alt-n</span>
        </div>
        <div className="about-note">
          キーバインドは「⚙ オプション → キーバインド設定…」で変更できます。Emacs キーバインドは無効化できます。
          Java は {engineLabel} コンテナ内でのみ実行されます。
        </div>
      </div>
    </div>
  );
}

function inferOutcome(result) {
  if (result.outcome) return result.outcome;
  const mode = result.options?.mode || 'bfs';
  if (result.options?.backend === 'apalache') {
    return result.ok
      ? { kind: 'apalache-bounded', label: 'Apalache（有界・長さ上限）', exhaustive: false, conclusive: false }
      : { kind: 'error', label: 'Apalache エラー', exhaustive: false, conclusive: false };
  }
  if (result.ok) {
    if (mode === 'simulate') return { kind: 'success-simulation', label: 'Simulation（サンプリング）', exhaustive: false };
    if (mode === 'dfs') return { kind: 'success-bounded', label: 'DFS（深さ制限）', exhaustive: false };
    return { kind: 'success', label: '全状態探索完了', exhaustive: true };
  }
  return { kind: 'error', label: '検証失敗', exhaustive: false, conclusive: false };
}

function ResultCard({ result, running, status, onJump }) {  if (!result) {
    return (
      <div className="result-card idle">
        <div className="rc-title">{running ? '検証を実行しています…' : '準備完了'}</div>
        <p>
          {running
            ? status.message
            : '検証対象（▶）と設定（✓）を確認して「検証実行」を押してください。PlusCal は自動で TLA+ に変換されます。'}
        </p>
        {!running && (
          <ul className="hints">
            <li><b>補完</b> — 編集中に候補表示 / Ctrl+Space</li>
            <li><b>Lint</b> — 構文は自動、SANY はボタンで実行</li>
            <li><b>ナビゲーション</b> — F12 定義 / Shift+F12 参照</li>
            <li><b>検証</b> — TLC / Apalache の結果と反例トレースを表示</li>
          </ul>
        )}
      </div>
    );
  }

  const stats = result.stats || {};
  const info = result.outcome || inferOutcome(result);
  const title = result.ok
    ? (info.exhaustive ? '✓ 検証成功（全状態探索）' : `✓ エラーなし（${info.label}）`)
    : `✕ ${info.label}`;
  const isApalache = result.backend === 'apalache' || result.options?.backend === 'apalache';
  const note = !result.ok
    ? (info.conclusive ? '反例が見つかりました。' : '検証は完了していません。')
    : (info.kind === 'success-simulation'
      ? 'Simulation のサンプリング結果です。全状態を網羅した証明ではありません。'
      : info.kind === 'success-bounded'
        ? '指定した深さまでの DFS です。より深い反例を見逃す可能性があります。'
        : info.kind === 'apalache-bounded'
          ? `Apalache の有界検査です。計算長 ${result.options?.apalacheLength ?? '—'} までの範囲でエラーなし（無制限の証明ではありません）。`
          : null);
  return (
    <div className={`result-card ${result.ok ? 'ok' : 'error'}`}>
      <div className="rc-title">
        <span>{title}</span>
        <span className={`rc-outcome ${info.kind}`}>{info.label}</span>
        {result.error && <span className="rc-error">{result.error}</span>}
      </div>
      {note && <div className="rc-note">{note}</div>}
      {result.stage && <div className="rc-stage">stage: {result.stage}</div>}
      {result.options && (
        <div className="rc-options">
          <span className={`mode-badge ${isApalache ? 'apalache' : result.options.mode}`}>
            {isApalache
              ? `Apalache length ${result.options.apalacheLength ?? '—'}`
              : result.options.mode === 'simulate' ? 'Simulation' : result.options.mode === 'dfs' ? 'DFS' : 'BFS'}
          </span>
          <span>workers {result.options.workers}</span>
          {result.options.diskMb != null && <span>disk {result.options.diskMb}MB</span>}
          {!isApalache && result.options.mode === 'simulate' && (
            <span>depth {result.options.depth} · {result.options.simulations} traces</span>
          )}
          {!isApalache && result.options.mode === 'dfs' && <span>dfid {result.options.dfidDepth}</span>}
          <span>{result.options.checkDeadlock ? 'deadlock check' : 'no deadlock check'}</span>
          {result.options.coverageMin > 0 && <span>coverage {result.options.coverageMin}m</span>}
          {result.options.dumpGraph && <span>graph</span>}
        </div>
      )}
      <div className="stats">
        {isApalache ? (
          <>
            <Stat label="計算長" value={result.options?.apalacheLength} />
            <Stat label="時間" value={stats.seconds != null ? `${stats.seconds}s` : undefined} />
            <Stat label="探索" value="有界" />
            <Stat label="エンジン" value="Apalache" />
          </>
        ) : (
          <>
            <Stat label="生成状態" value={stats.generated} />
            <Stat label="到達状態" value={stats.distinct} />
            <Stat label="探索深さ" value={stats.depth} />
            <Stat label="時間" value={stats.seconds != null ? `${stats.seconds}s` : undefined} />
          </>
        )}
      </div>
      {result.coverage && (
        <details className="coverage">
          <summary>カバレッジ</summary>
          <pre>{result.coverage}</pre>
        </details>
      )}
      {result.trace?.length > 0 && (
        <div className="trace">
          <div className="trace-title">反例トレース（{result.trace.length} 状態）</div>
          {result.trace.map((s) => (
            <details key={s.index} className="trace-state" open={s.index === result.trace.length}>
              <summary>
                <span className="state-badge">State {s.index}</span>
                <span className="state-pred">{s.predicate}</span>
              </summary>
              <pre>{s.lines.join('\n')}</pre>
            </details>
          ))}
        </div>
      )}
      {result.diagnostics?.length > 0 && (
        <div className="rc-diags">
          {result.diagnostics.map((d, i) => (
            <button key={i} className="diag err" onClick={() => onJump(d)}>
              <span className="diag-icon">✕</span>
              <span className="diag-body">
                <span className="diag-msg">{d.message}</span>
                <span className="diag-meta">
                  {d.file ? `${d.file} · ` : ''}{d.line}:{d.col}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat-value">{value ?? '—'}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

async function readZipEntries(file) {
  if (file.size > 10_000_000) {
    throw new Error('ZIP が大きすぎます（上限 10MB）');
  }
  const buffer = await file.arrayBuffer();
  const worker = new Worker(new URL('./zip-worker.js', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        worker.terminate();
        reject(new Error('ZIP の展開がタイムアウトしました'));
      }, 30_000);
      worker.onmessage = (event) => {
        clearTimeout(timer);
        worker.terminate();
        const data = event.data;
        if (data.ok) resolve(data.entries);
        else reject(new Error(data.error || 'ZIP の展開に失敗しました'));
      };
      worker.onerror = (event) => {
        clearTimeout(timer);
        worker.terminate();
        reject(new Error(event.message || 'ZIP worker エラー'));
      };
      worker.postMessage({ buffer }, [buffer]);
    });
  } finally {
    worker.terminate();
  }
}

function offsetToLineCol(text, offset) {
  const pos = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, pos);
  return {
    line: before.split('\n').length,
    col: pos - (before.lastIndexOf('\n') + 1) + 1,
  };
}

function toDiagItems(list, files, mainId) {
  const out = [];
  const byFile = new Map();
  for (const d of list) {
    const file = files.find((f) => f.name === d.file)
      || files.find((f) => f.id === mainId)
      || files.find((f) => f.name.endsWith('.tla'));
    const text = file?.content || '';
    const from = lineColToOffset(text, d.line || 1, d.col || 1);
    let to = d.endLine ? lineColToOffset(text, d.endLine, d.endCol || d.col || 1) : from + 1;
    if (to <= from) to = Math.min(from + 1, text.length);
    const item = {
      fileId: file?.id,
      fileName: file?.name || d.file || '?',
      from: Math.min(from, Math.max(0, text.length - 1)),
      to,
      severity: d.severity === 'warning' ? 'warning' : 'error',
      message: d.message,
      source: d.source,
      line: d.line || 1,
      col: d.col || 1,
      endLine: d.endLine,
      endCol: d.endCol,
    };
    out.push(item);
    if (file) {
      const arr = byFile.get(file.id) || [];
      arr.push({ from: item.from, to: item.to, severity: item.severity, message: item.message, source: item.source });
      byFile.set(file.id, arr);
    }
  }
  return { items: out, byFile };
}

function mergeDiagItems(a, b) {
  const seen = new Set();
  const out = [];
  for (const d of [...a, ...b]) {
    const key = `${d.fileName}:${d.line}:${d.col}:${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out.sort((x, y) => (x.fileName || '').localeCompare(y.fileName || '') || (x.line || 0) - (y.line || 0));
}
