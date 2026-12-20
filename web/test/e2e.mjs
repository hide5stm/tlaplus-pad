import { chromium } from 'playwright-core';
import { zipSync, strToU8 } from 'fflate';
import fs from 'node:fs/promises';
import { COURSE, SAMPLES } from '../src/samples.js';
import { checkExampleResult } from '../src/learning/example-check.js';
import { REPL_LESSONS } from '../src/learning/repl-lessons.js';
import { extractReplResult, stripAnsi } from '../src/learning/repl.js';

const OUT = new URL('./', import.meta.url).pathname;
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:5173/';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 1 });
page.on('dialog', async (dialog) => {
  if (dialog.type() === 'prompt') await dialog.accept('Twice');
  else await dialog.accept();
});

const consoleErrors = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`${m.text()} @ ${m.location()?.url || '?'}`);
  if (process.env.VERBOSE) console.log('CONSOLE', m.type(), m.text());
});
page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR: ${e.message}`));

const fileRow = (name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page.locator('.file-item').filter({ has: page.locator('.file-name', { hasText: new RegExp(`^${escaped}$`) }) });
};
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
};

await page.goto(APP_URL, { waitUntil: 'networkidle' });
await page.waitForSelector('.cm-editor', { timeout: 15000 });
check('エディタが2つ以上表示される', (await page.locator('.cm-editor').count()) >= 2);
await page.waitForFunction(
  () => !/接続確認中/.test(document.querySelector('.health')?.textContent || ''),
  null,
  { timeout: 20000 },
);
const healthText = await page.locator('.health').innerText();
check('コンテナサンドボックスが有効', /(Docker|Podman) ready/.test(healthText), healthText);
const healthState = await (await page.request.get(new URL('/api/health', APP_URL).toString())).json();
check('コンテナエンジンとバージョンが検出される',
  ['docker', 'podman'].includes(healthState.docker?.engine) && Boolean(healthState.docker?.engineVersion),
  `${healthState.docker?.engine} ${healthState.docker?.engineVersion}`);

async function verifyApi(mode, cfgFile, extra = {}) {
  const files = [{ name: 'Counter.tla', content: await fs.readFile('specs/Counter.tla', 'utf8') }];
  const cfg = await fs.readFile(cfgFile, 'utf8');
  const res = await page.request.post(new URL('/api/verify', APP_URL).toString(), {
    data: { files, main: 'Counter.tla', cfg, options: { workers: 1, timeoutSec: 30, memoryMb: 512, mode, ...extra } },
  });
  const text = await res.text();
  const events = text.split('\n\n').filter(Boolean)
    .map((block) => { try { return JSON.parse(block.replace(/^data: /, '')); } catch { return null; } })
    .filter(Boolean);
  return events.find((e) => e.type === 'result');
}

const simResult = await verifyApi('simulate', 'specs/Counter.cfg', { simulations: 20, depth: 10 });
check('Simulation を網羅的検証と区別する', simResult?.ok === true && simResult?.outcome?.kind === 'success-simulation' && simResult?.exhaustive === false, JSON.stringify(simResult?.outcome));
const dfsResult = await verifyApi('dfs', 'specs/Counter.cfg', { dfidDepth: 4 });
check('DFS を深さ制限付きとして分類する', dfsResult?.ok === true && dfsResult?.outcome?.kind === 'success-bounded' && dfsResult?.exhaustive === false, JSON.stringify(dfsResult?.outcome));

const badSpec = `---- MODULE BadSem ----
EXTENDS Integers

(*--algorithm BadSem {
variables x = 0;
process (p \\in {1, 2}) {
  inc: x := bar + 1;
}
} *)

====
`;
const lintRes = await page.request.post(new URL('/api/lint', APP_URL).toString(), {
  data: { files: [{ name: 'BadSem.tla', content: badSpec }], main: 'BadSem.tla' },
});
const lintJson = await lintRes.json();
check('PlusCal の SANY 診断が元のラベル行にマップされる', lintJson.diagnostics?.[0]?.line === 7, `line=${lintJson.diagnostics?.[0]?.line} translated=${lintJson.diagnostics?.[0]?.translatedLine}`);

// --- 1. completion ---------------------------------------------------------
const specEditor = page.locator('.pane.left .cm-content').first();
await specEditor.click();
await page.keyboard.press('Control+End');
await page.keyboard.type('\n\\su');
await page.waitForTimeout(700);
const ac = page.locator('.cm-tooltip-autocomplete');
const acVisible = await ac.isVisible().catch(() => false);
let acText = '';
if (acVisible) acText = (await ac.innerText()).slice(0, 300);
check('補完ポップアップが出る', acVisible, acText.replace(/\n/g, ' | '));
check('補完候補に \\subseteq がある', acText.includes('subseteq'), acText.slice(0, 120));
await page.screenshot({ path: OUT + 'shot-completion.png' });

// Undo the inserted text
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);

// Reload a pristine sample (select change resets the document)
await page.locator('.top-actions select').selectOption('bug');
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);

// --- 2. server lint (SANY) -------------------------------------------------
await page.getByRole('button', { name: /Lint/ }).click();
await page.waitForFunction(
  () => !/SANY で解析中/.test(document.querySelector('.run-status')?.textContent || ''),
  null,
  { timeout: 30000 },
);
const diagTabActive = await page.locator('.tab.active', { hasText: '診断' }).count();
check('Lint 後に診断タブが開く', diagTabActive > 0);
const lintStatus = await page.locator('.run-status').innerText();
check('Lint 完了ステータス', /Lint 完了/.test(lintStatus), lintStatus);
await page.screenshot({ path: OUT + 'shot-lint-sany.png' });

// --- 3. local lint (tree-sitter) ------------------------------------------
await page.locator('.pane.left .cm-content').first().click();
await page.keyboard.press('Control+Home');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.keyboard.type('Broken == 1 +');
await page.waitForTimeout(2600);
const markers = await page.locator('.cm-lint-marker-error, .cm-lintRange-error').count();
check('構文エラーが gutter に表示される', markers > 0, `markers=${markers}`);
await page.screenshot({ path: OUT + 'shot-lint-local.png' });

// reset
await page.locator('.top-actions select').selectOption('bug');
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(500);

// --- 4. verify success -----------------------------------------------------
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const okCard = await page.locator('.result-card').getAttribute('class');
check('正常な仕様の検証が成功する', okCard.includes('ok'), okCard);
const statsText = await page.locator('.result-card').innerText();
check('TLC 統計が表示される', /生成状態/.test(statsText) && /到達状態/.test(statsText));
await page.screenshot({ path: OUT + 'shot-verify-ok.png' });

// --- 4b. Peterson mutual exclusion ----------------------------------------
await page.locator('.top-actions select').selectOption('peterson');
await page.waitForTimeout(500);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const petersonClass = await page.locator('.result-card').getAttribute('class');
const petersonText = await page.locator('.result-card').innerText();
check('Peterson 相互排他の検証が成功する', petersonClass.includes('ok'), petersonText.split('\n')[0]);
await page.screenshot({ path: OUT + 'shot-peterson.png' });

// --- 5. verify violation ---------------------------------------------------
await page.locator('.top-actions select').selectOption('bug');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.error, .result-card.ok', { timeout: 60000 });
const bugText = await page.locator('.result-card').innerText();
check('反例（不変条件違反）を検出する', /Invariant Invariant is violated/.test(bugText), bugText.split('\n')[0]);
check('結果を不変条件違反として分類する', /不変条件違反/.test(await page.locator('.rc-outcome').innerText()));
check('反例トレースが表示される', (await page.locator('.trace-state').count()) > 0,
  `states=${await page.locator('.trace-state').count()}`);
await page.screenshot({ path: OUT + 'shot-verify-bug.png' });

// --- 6. translated tab -----------------------------------------------------
await page.getByRole('button', { name: /生成 TLA\+/ }).click();
await page.waitForTimeout(500);
const translated = await page.locator('.editor-host.translated .cm-content').innerText();
check('生成 TLA+ が表示される', /BEGIN TRANSLATION/.test(translated), `${translated.length} chars`);
await page.screenshot({ path: OUT + 'shot-translated.png' });

// --- 7. interactive trace explorer ---------------------------------------
await page.getByRole('button', { name: /トレース/ }).click();
await page.waitForTimeout(500);
const stepCount = await page.locator('.step-pill').count();
check('トレースに全状態が並ぶ', stepCount === 4, `steps=${stepCount}`);
await page.locator('button[title="最初"]').click();
await page.locator('button[title="次へ"]').click();
const changedVars = await page.locator('.trace-var.changed').count();
check('状態間の変数差分が強調される', changedVars > 0, `changed=${changedVars}`);
const transitionCount = await page.locator('.transition-item').count();
check('状態遷移の一覧が表示される', transitionCount > 0, `transitions=${transitionCount}`);
const transFilterOptions = await page.locator('.trans-filter option').count();
if (transFilterOptions > 1) {
  await page.locator('.trans-filter').selectOption({ index: 1 });
  const filteredTransitions = await page.locator('.transition-item').count();
  check('アクションで遷移を絞り込める', filteredTransitions > 0 && filteredTransitions <= transitionCount,
    `filtered=${filteredTransitions}/${transitionCount}`);
  await page.locator('.trans-filter').selectOption('');
}
await page.locator('.trace-filter input').check();
const filteredVars = await page.locator('.trace-var').count();
check('変更のみフィルタで差分変数だけを表示する', filteredVars === changedVars && filteredVars > 0,
  `filtered=${filteredVars} changed=${changedVars}`);
await page.locator('.trace-filter input').uncheck();
await page.locator('.transition-item').first().click();
await page.waitForTimeout(200);
check('遷移一覧から状態へ移動できる', /State \d+ \/ 4/.test(await page.locator('.trace-pos').innerText()),
  await page.locator('.trace-pos').innerText());
await page.screenshot({ path: OUT + 'shot-trace-explorer.png' });
const traceDownloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'JSON', exact: true }).click();
const traceDownload = await traceDownloadPromise;
check('トレースを JSON でエクスポートできる', /^tla-trace-.*\.json$/.test(traceDownload.suggestedFilename()), traceDownload.suggestedFilename());
const traceJson = JSON.parse(await fs.readFile(await traceDownload.path(), 'utf8'));
check('トレース JSON に状態遷移と変数差分が含まれる',
  (traceJson.transitions?.length || 0) > 0 && (traceJson.transitions?.[0]?.changes?.length || 0) > 0,
  `transitions=${traceJson.transitions?.length} changes=${traceJson.transitions?.[0]?.changes?.length}`);
await page.locator('.action-link').click();
await page.waitForTimeout(500);
const traceActiveFile = await page.locator('.file-item.active .file-name').innerText();
const traceStatus = await page.locator('.statusbar').innerText();
check('アクションから PlusCal ラベルへジャンプする', traceActiveFile === 'Counter.tla' && /Ln 11/.test(traceStatus), `${traceActiveFile} / ${traceStatus}`);
await page.getByRole('button', { name: /トレース/ }).click();
await page.waitForTimeout(300);
await page.locator('.action-tla').click();
await page.waitForTimeout(500);
const activeTabAfterTla = await page.locator('.tabs .tab.active').innerText();
const tlaStatus = await page.locator('.statusbar').innerText();
check('アクションから生成 TLA+ の該当行へジャンプできる',
  /生成 TLA\+/.test(activeTabAfterTla) && /Ln \d+/.test(tlaStatus) && !/Ln 1,/.test(tlaStatus),
  `${activeTabAfterTla} / ${tlaStatus}`);

// --- 8. model (cfg) form editor ------------------------------------------
await page.getByRole('button', { name: 'モデル', exact: true }).click();
await page.waitForTimeout(400);
const constRows = await page.locator('.const-row').count();
check('cfg フォームに定数が表示される', constRows === 2, `rows=${constRows}`);
const maxRow = page.locator('.const-row').nth(1);
await maxRow.locator('input').nth(1).fill('3');
await page.getByRole('button', { name: '適用', exact: true }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'テキストで開く', exact: true }).click();
await page.waitForTimeout(500);
const cfgText = await page.locator('.editor-slot:visible .cm-content').innerText();
check('フォーム編集が cfg に反映される', /Max = 3/.test(cfgText), cfgText.replace(/\n/g, ' | ').slice(0, 120));
await page.screenshot({ path: OUT + 'shot-model-editor.png' });

// --- 9. TLC options -------------------------------------------------------
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /オプション/ }).click();
check('TLC オプションが開く', await page.locator('.options-bar').isVisible());
const presetSelect = page.locator('.options-bar label', { hasText: 'プリセット' }).locator('select');
check('大規模実行プリセットが選択できる', await presetSelect.isVisible());
await presetSelect.selectOption('large-bfs');
await page.waitForTimeout(200);
const presetWorkers = await page.locator('.mini', { hasText: 'workers' }).locator('select').inputValue();
const presetTimeout = await page.locator('.mini', { hasText: 'timeout' }).locator('select').inputValue();
const presetHeap = await page.locator('.mini', { hasText: 'heap' }).locator('select').inputValue();
check('大規模 BFS プリセットが resources を設定する',
  presetWorkers === '8' && presetTimeout === '1800' && presetHeap === '4096',
  `workers=${presetWorkers} timeout=${presetTimeout} heap=${presetHeap}`);
await page.screenshot({ path: OUT + 'shot-large-options.png' });
const diskInput = page.locator('.options-bar label', { hasText: 'ディスク上限' }).locator('input');
check('ディスク上限を設定できる', (await diskInput.inputValue()) === '4096' && (await diskInput.getAttribute('max')) === '4096');
await presetSelect.selectOption('standard');
await page.waitForTimeout(200);
const coverageInput = page.locator('.options-bar label', { hasText: 'カバレッジ' }).locator('input');
await coverageInput.fill('1');
await page.getByRole('button', { name: '閉じる', exact: true }).click();
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
check('TLC オプション付きで検証できる', /検証成功/.test(await page.locator('.result-card').innerText()));
const coverageShown = await page.locator('details.coverage').count();
check('カバレッジ統計が表示される', coverageShown === 1, `details=${coverageShown}`);

// --- 10. fonts ------------------------------------------------------------
const fontSizes = await page.evaluate(() => ({
  editor: getComputedStyle(document.querySelector('.editor-slot:not([style*="display: none"]) .cm-editor')).fontSize,
  log: getComputedStyle(document.querySelector('.log')).fontSize,
  status: getComputedStyle(document.querySelector('.statusbar')).fontSize,
}));
check('エディタのフォントが 15px', fontSizes.editor === '15px', fontSizes.editor);
check('出力ログのフォントが 16px', fontSizes.log === '16px', fontSizes.log);
check('ステータスバーのフォントが 12px', fontSizes.status === '12px', fontSizes.status);

// --- 10b. Emacs key bindings ---------------------------------------------
const emacsEditor = page.locator('.editor-slot:visible .cm-content');
await emacsEditor.click();
const statusPos = async () => {
  const text = await page.locator('.statusbar').innerText();
  const m = text.match(/Ln (\d+), Col (\d+)/);
  return m ? { line: Number(m[1]), col: Number(m[2]) } : { line: 0, col: 0 };
};

await page.keyboard.press('Control+Home');
const posHome = await statusPos();
await page.keyboard.press('Control+e');
const posEnd = await statusPos();
check('Ctrl-e で行末へ移動', posEnd.line === 1 && posEnd.col > posHome.col, `col=${posEnd.col}`);
await page.keyboard.press('Control+a');
const posStart = await statusPos();
check('Ctrl-a で行頭へ移動', posStart.col === 1, `col=${posStart.col}`);
await page.keyboard.press('Control+n');
const posDown = await statusPos();
await page.keyboard.press('Control+p');
const posUp = await statusPos();
check('Ctrl-n / Ctrl-p で上下移動', posDown.line === 2 && posUp.line === 1, `${posDown.line} -> ${posUp.line}`);

await page.keyboard.press('Control+Home');
const beforeDelete = await emacsEditor.innerText();
await page.keyboard.press('Control+d');
const afterDelete = await emacsEditor.innerText();
check('Ctrl-d で 1 文字削除', afterDelete.length === beforeDelete.length - 1, `${beforeDelete.length} -> ${afterDelete.length}`);
await page.keyboard.press('Control+z');
await page.waitForTimeout(200);
await page.keyboard.press('Control+Home');
await page.keyboard.press('Alt+n');
const posAltDown = await statusPos();
await page.keyboard.press('Alt+p');
const posAltUp = await statusPos();
check('Alt-n / Alt-p の代替キーで上下移動', posAltDown.line === 2 && posAltUp.line === 1, `${posAltDown.line} -> ${posAltUp.line}`);

const beforeKill = await emacsEditor.innerText();
await page.keyboard.press('Control+Home');
await page.keyboard.press('Control+k');
const afterKill = await emacsEditor.innerText();
check('Ctrl-k で行末まで kill', !afterKill.startsWith('---- MODULE'), afterKill.slice(0, 30).replace(/\n/g, '|'));
await page.keyboard.press('Control+y');
const afterYank = await emacsEditor.innerText();
check('Ctrl-y で kill した行を yank', afterYank === beforeKill, `${beforeKill.length} -> ${afterYank.length}`);

await page.keyboard.press('Control+Home');
await page.keyboard.press('Control+k');
await page.keyboard.press('Control+k');
const afterDoubleKill = await emacsEditor.innerText();
await page.keyboard.press('Control+y');
const afterDoubleYank = await emacsEditor.innerText();
check('連続 Ctrl-k が 1 つの kill に連結される', !afterDoubleKill.includes('---- MODULE') && afterDoubleYank === beforeKill);

await page.keyboard.press('Control+Home');
await page.keyboard.press('Control+v');
const posPage = await statusPos();
check('Ctrl-v でページ送り', posPage.line > 1, `line=${posPage.line}`);
await page.keyboard.press('Control+Home');

// Completion-aware Ctrl-n
await page.keyboard.press('Control+End');
await page.keyboard.type('\\su');
await page.waitForTimeout(800);
const popupVisible = await page.locator('.cm-tooltip-autocomplete').isVisible().catch(() => false);
let selectedBefore = '';
let selectedAfter = '';
if (popupVisible) {
  selectedBefore = await page.locator('.cm-tooltip-autocomplete li[aria-selected]').first().innerText().catch(() => '');
  await page.keyboard.press('Control+n');
  selectedAfter = await page.locator('.cm-tooltip-autocomplete li[aria-selected]').first().innerText().catch(() => '');
}
check('補完表示中の Ctrl-n は候補選択', popupVisible && selectedAfter !== selectedBefore, `${selectedBefore.slice(0, 30)} -> ${selectedAfter.slice(0, 30)}`);
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z');

// Emacs toggle
await page.getByRole('button', { name: /オプション/ }).click();
const emacsToggle = page.locator('.options-bar label', { hasText: 'Emacs キーバインド' }).locator('input[type=checkbox]');
check('Emacs キーバインドが既定で有効', await emacsToggle.isChecked());
await emacsToggle.uncheck();
await page.getByRole('button', { name: '閉じる', exact: true }).click();
await page.getByRole('button', { name: /オプション/ }).click();
check('Emacs キーバインドを無効化できる', !(await emacsToggle.isChecked()));
await emacsToggle.check();
await page.getByRole('button', { name: '閉じる', exact: true }).click();

// Comment toggle / folding
await emacsEditor.click();
await page.keyboard.press('Control+Home');
const beforeComment = await emacsEditor.innerText();
await page.keyboard.press('Control+/');
await page.waitForTimeout(300);
const afterComment = await emacsEditor.innerText();
check('Ctrl-/ でコメント切替', /\\\*/.test(afterComment) && afterComment !== beforeComment, afterComment.slice(0, 30).replace(/\n/g, '|'));
await page.keyboard.press('Control+/');
await page.waitForTimeout(300);
check('Ctrl-/ でコメントを元に戻せる', (await emacsEditor.innerText()) === beforeComment);
const foldGutters = await page.locator('.cm-foldGutter .cm-gutterElement').count();
check('コード折りたたみガターが表示される', foldGutters > 0, `elements=${foldGutters}`);

// --- 10c. version / about -------------------------------------------------
const chip = await page.locator('.version-chip').innerText();
check('ヘッダーにバージョンが常時表示される', /^v\d+\.\d+\.\d+/.test(chip), chip);
await page.locator('.logo-wrap').hover();
await page.waitForTimeout(300);
const tooltipText = await page.locator('.logo-tooltip').innerText();
check('ロゴのホバーでバージョン情報が出る', /TLA\+ Tools/.test(tooltipText) && /TLC build/.test(tooltipText), tooltipText.replace(/\n/g, ' | ').slice(0, 120));
await page.locator('.about-btn').click();
await page.waitForTimeout(300);
const aboutText = await page.locator('.about-modal').innerText();
check('About モーダルに詳細バージョンが表示される', /TLA\+ Pad/.test(aboutText) && /tlaplus-pad-jre:17/.test(aboutText) && /TLC build/.test(aboutText));
check('About に JAR ハッシュと SBOM が表示される', /TLA\+ jar SHA-256/.test(aboutText) && /SBOM/.test(aboutText));
check('About にアプリ固有ショートカット一覧がある', /アプリのショートカット/.test(aboutText) && /検証実行/.test(aboutText) && /定義へジャンプ/.test(aboutText));
check('About にブラウザ標準ショートカットの説明がない', !/新しいウィンドウ/.test(aboutText) && !/Chromium/.test(aboutText));
await page.screenshot({ path: OUT + 'shot-about.png' });
await page.locator('.about-close').click();

// --- 11. run history ------------------------------------------------------
await page.getByRole('button', { name: /履歴/ }).click();
await page.waitForTimeout(500);
const historyRows = await page.locator('.history-item').count();
check('実行履歴が保存される', historyRows >= 4, `runs=${historyRows}`);
check('履歴に実行環境メタデータが保存される', (await page.locator('.history-env').count()) > 0);
check('履歴にスナップショットハッシュが表示される', (await page.locator('.hist-hash').count()) > 0);

const runDownloadPromise = page.waitForEvent('download');
await page.locator('.history-item .history-actions button').filter({ hasText: 'JSON' }).first().click();
const runDownload = await runDownloadPromise;
check('実行バンドルを JSON でエクスポートできる', /^run-.*\.json$/.test(runDownload.suggestedFilename()), runDownload.suggestedFilename());
const runJson = await fs.readFile(await runDownload.path(), 'utf8');
const runData = JSON.parse(runJson);
check('実行バンドルに環境とスナップショットが含まれる',
  /^[0-9a-f]{16}$/.test(runData.snapshotHash || '') && /^[0-9a-f]{64}$/.test(runData.environment?.jarHash || ''),
  `hash=${runData.snapshotHash} jar=${runData.environment?.jarHash?.slice(0, 12)}…`);
await page.locator('.history-head input[type=file]').setInputFiles({
  name: 'run-import.json', mimeType: 'application/json', buffer: Buffer.from(runJson),
});
await page.waitForTimeout(700);
await page.getByRole('button', { name: /履歴/ }).click();
await page.waitForTimeout(400);
const importedRows = await page.locator('.history-item').count();
check('実行バンドルをインポートできる', importedRows === historyRows + 1, `${historyRows} -> ${importedRows}`);

const compareChecks = page.locator('.compare-pick input');
await compareChecks.nth(0).check();
await compareChecks.nth(1).check();
await page.waitForTimeout(300);
const compareText = await page.locator('.run-compare').innerText();
check('2 件の実行結果を比較できる', /実行の比較/.test(compareText) && /到達状態/.test(compareText));
check('比較にスナップショットと環境が表示される',
  /スナップショット/.test(compareText) && /同一スナップショット|スナップショットが異なります/.test(compareText),
  compareText.replace(/\n/g, ' | ').slice(0, 140));
await page.screenshot({ path: OUT + 'shot-history-compare.png' });

await page.locator('.history-main').first().click();
await page.waitForTimeout(400);
check('履歴から結果を再表示できる', await page.locator('.history-banner').isVisible());
await page.screenshot({ path: OUT + 'shot-history.png' });

// --- 12. multi-module import ---------------------------------------------
const libTla = `---- MODULE Lib ----\nEXTENDS Naturals\n\nDouble(n) == n * 2\n\n====\n`;
const mainTla = `---- MODULE Main ----\nEXTENDS Naturals, TLC, Lib\n\nVARIABLE x\n\nInit == x = 0\nNext == x' = (x + 1) % 3\nSpec == Init /\\ [][Next]_x\nInv == x \\in 0..Double(1)\n\n====\n`;
const mainCfg = `SPECIFICATION Spec\nINVARIANT Inv\n`;
await page.locator('input[type=file]').setInputFiles([
  { name: 'Lib.tla', mimeType: 'text/plain', buffer: Buffer.from(libTla) },
  { name: 'Main.tla', mimeType: 'text/plain', buffer: Buffer.from(mainTla) },
  { name: 'Main.cfg', mimeType: 'text/plain', buffer: Buffer.from(mainCfg) },
]);
await page.waitForTimeout(900);
const fileNames = await page.locator('.file-item .file-name').allInnerTexts();
check('複数ファイルをインポートできる', ['Lib.tla', 'Main.tla', 'Main.cfg'].every((n) => fileNames.includes(n)), fileNames.join(', '));

const mainRow = fileRow('Main.tla');
await mainRow.hover();
await mainRow.locator('button[title="検証対象にする"]').click();
const cfgRow = fileRow('Main.cfg');
await cfgRow.hover();
await cfgRow.locator('button[title="使用する設定にする"]').click();
await page.waitForTimeout(300);
const badges = await page.locator('.file-item .badge.main').count();
check('検証対象モジュールを切り替えられる', badges === 1);

await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
const multiText = await page.locator('.result-card').innerText();
check('複数モジュール（EXTENDS Lib）の検証が成功する', /検証成功/.test(multiText), multiText.split('\n')[0]);
await page.screenshot({ path: OUT + 'shot-multimodule.png' });

// --- 12b. expression evaluation ------------------------------------------
await page.getByRole('button', { name: 'モデル', exact: true }).click();
await page.waitForTimeout(400);
await page.locator('.eval-input').fill('1 + 2 * 3');
await page.getByRole('button', { name: '評価', exact: true }).click();
await page.waitForSelector('.eval-result', { timeout: 60000 });
const evalText = await page.locator('.eval-result').innerText();
check('式を評価できる', /7/.test(evalText), evalText.slice(0, 80));

// --- 12c. state graph -----------------------------------------------------
await page.getByRole('button', { name: /オプション/ }).click();
const graphToggle = page.locator('.options-bar label', { hasText: '状態グラフを生成' }).locator('input[type=checkbox]');
await graphToggle.check();
await page.getByRole('button', { name: '閉じる', exact: true }).click();
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok, .result-card.error', { timeout: 60000 });
await page.getByRole('button', { name: 'グラフ', exact: true }).click();
await page.waitForSelector('.graph-image', { timeout: 30000 });
check('状態グラフが SVG で描画される', (await page.locator('.graph-image').count()) === 1);
await page.screenshot({ path: OUT + 'shot-graph.png' });

// --- 12d. unresolved module warning --------------------------------------
const orphan = `---- MODULE Orphan ----\nEXTENDS Integers, MissingModule\n\nVARIABLE x\n\nInit == x = 0\nNext == x' = x\n====\n`;
await page.locator('input[type=file]').setInputFiles({ name: 'Orphan.tla', mimeType: 'text/plain', buffer: Buffer.from(orphan) });
await page.waitForTimeout(900);
const orphanWarn = await fileRow('Orphan.tla').locator('.badge.warn').count();
check('未解決モジュールを検出する', orphanWarn > 0, `badges=${orphanWarn}`);
await page.getByRole('button', { name: /診断/ }).click();
const diagText = await page.locator('.diagnostics').innerText();
check('未解決モジュールが診断に表示される', /未解決のモジュール: MissingModule/.test(diagText), diagText.slice(0, 120).replace(/\n/g, ' | '));

// --- 12e. F2 rename -------------------------------------------------------
await fileRow('Lib.tla').click();
await page.waitForTimeout(300);
await page.locator('.editor-slot:visible .cm-content').click();
await page.keyboard.press('Control+Home');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('F2');
await page.waitForTimeout(900);
const libAfterRename = await page.locator('.editor-slot:visible .cm-content').innerText();
check('F2 でシンボル名を変更できる', /Twice/.test(libAfterRename), libAfterRename.split('\n').slice(0, 5).join(' | '));
await fileRow('Main.tla').click();
await page.waitForTimeout(400);
const mainAfterRename = await page.locator('.editor-slot:visible .cm-content').innerText();
check('F2 の変更が参照側にも反映される', /Twice/.test(mainAfterRename), mainAfterRename.split('\n').slice(0, 8).join(' | '));

// --- 12f. ZIP import ------------------------------------------------------
const zipFiles = {
  'proj/README.txt': strToU8('this file is not a TLA+ module'),
  'proj/ZipLib.tla': strToU8(`---- MODULE ZipLib ----\nEXTENDS Naturals\n\nValue == 42\n\n====\n`),
  'proj/ZipMain.tla': strToU8(`---- MODULE ZipMain ----\nEXTENDS Naturals, ZipLib\n\nVARIABLE z\n\nInit == z = 0\nNext == z' = z\nInv == z = Value\n====\n`),
  'proj/ZipMain.cfg': strToU8('SPECIFICATION Spec\n'),
};
await page.locator('input[type=file]').setInputFiles({
  name: 'project.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync(zipFiles)),
});
await page.waitForTimeout(900);
const zipNames = await page.locator('.file-item .file-name').allInnerTexts();
check('ZIP をインポートできる', ['ZipLib.tla', 'ZipMain.tla', 'ZipMain.cfg'].every((n) => zipNames.includes(n)), zipNames.join(', '));

// --- 8. go-to-definition / references / outline ----------------------------
await fileRow('Main.tla').click();
await page.waitForTimeout(300);
const visibleEditor = page.locator('.editor-slot:visible .cm-content');
await visibleEditor.click();
await page.keyboard.press('Control+Home');
for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Home');
for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.press('F12');
await page.waitForTimeout(600);
const activeAfterF12 = await page.locator('.file-item.active .file-name').innerText();
check('F12 で別モジュールの定義へジャンプする', activeAfterF12 === 'Lib.tla', activeAfterF12);

await page.keyboard.press('Shift+F12');
await page.waitForTimeout(500);
const refTabActive = await page.locator('.tab.active', { hasText: '参照' }).count();
check('Shift+F12 で参照検索が開く', refTabActive > 0);
const refs = await page.locator('.ref-item').count();
check('参照が 1 件以上見つかる', refs > 0, `refs=${refs}`);
await page.screenshot({ path: OUT + 'shot-references.png' });

await page.getByRole('button', { name: 'アウトライン' }).click();
await page.waitForTimeout(500);
const outlineText = await page.locator('.outline').innerText();
check('アウトラインにシンボルが表示される', /Twice|Double/.test(outlineText), outlineText.split('\n').slice(0, 5).join(' | '));
await page.screenshot({ path: OUT + 'shot-outline.png' });

// --- 8b. scoped navigation / outline search / formatter / palette ---------
const scopeTla = [
  '---- MODULE Scope ----   ',
  'EXTENDS Naturals',
  '',
  '',
  '',
  'VARIABLE x',
  '',
  'Foo(a) ==',
  '  LET b == a + 1',
  '  IN \\A c \\in 1..3 : b + c',
  '',
  'Bar(a) ==',
  '  LET b == a + 2',
  '  IN b + 1',
  '',
  '====',
].join('\n');
await page.locator('input[type=file]').setInputFiles({ name: 'Scope.tla', mimeType: 'text/plain', buffer: Buffer.from(scopeTla) });
await page.waitForTimeout(700);
await fileRow('Scope.tla').click();
await page.waitForTimeout(500);

const openPalette = async () => {
  await page.keyboard.press('Control+Shift+P');
  await page.waitForSelector('.command-palette', { timeout: 3000 });
  await page.locator('.command-input').fill('定義へ');
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
};
const cursorAt = async (line, col) => {
  await page.locator('.editor-slot:visible .cm-content').click();
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < line - 1; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  await page.keyboard.press('Home');
  for (let i = 0; i < col - 1; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
};

await cursorAt(14, 6);
await openPalette();
const shadowStatus = await page.locator('.statusbar').innerText();
check('内側スコープの LET 定義へ移動する', /Ln 13/.test(shadowStatus), shadowStatus);
await cursorAt(10, 22);
await openPalette();
const outerStatus = await page.locator('.statusbar').innerText();
check('先に定義された LET へ移動する', /Ln 9/.test(outerStatus), outerStatus);
await cursorAt(10, 26);
await openPalette();
const boundStatus = await page.locator('.run-status').innerText();
check('量化子の束縛変数へ移動する', /c の定義へ移動/.test(boundStatus), boundStatus);
await page.locator('.editor-slot:visible .cm-content').click();
await page.keyboard.press('Control+Shift+F');
await page.waitForSelector('.cm-search', { timeout: 3000 });
check('Ctrl+Shift+F でエディタ内検索を開ける', await page.locator('.cm-search').isVisible());
await page.keyboard.press('Escape');

await page.getByRole('button', { name: 'アウトライン' }).click();
await page.waitForTimeout(400);
const allOutlineGroups = await page.locator('.outline-group').count();
check('アウトラインを種類ごとにグループ化する', allOutlineGroups >= 2, `groups=${allOutlineGroups}`);
await page.locator('.outline-search').fill('Bar');
await page.waitForTimeout(200);
const filteredOutline = await page.locator('.outline-item').count();
check('アウトラインを検索で絞り込める', filteredOutline === 1, `items=${filteredOutline}`);
await page.screenshot({ path: OUT + 'shot-outline-search.png' });
await page.locator('.outline-search').fill('');

await page.locator('.editor-slot:visible .cm-content').click();
await page.keyboard.press('Control+Shift+P');
await page.waitForSelector('.command-palette');
await page.locator('.command-input').fill('整形');
await page.waitForTimeout(150);
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
const formattedScope = await page.evaluate(() => {
  const ws = JSON.parse(localStorage.getItem('tlaplus-studio.workspace.v2') || 'null');
  return ws?.files?.find((f) => f.name === 'Scope.tla')?.content || '';
});
check('コマンドパレットから文書を整形できる',
  !/[ \t]+$/m.test(formattedScope) && !/\n{3,}/.test(formattedScope), formattedScope.split('\n').slice(0, 6).join(' | '));

await page.getByRole('button', { name: /オプション/ }).click();
await page.getByRole('button', { name: 'キーバインド設定…' }).click();
await page.waitForSelector('.keybindings-modal');
const paletteRow = page.locator('.keybinding-row', { hasText: 'コマンドパレット' }).locator('select');
await paletteRow.selectOption('Alt-x');
await page.screenshot({ path: OUT + 'shot-keybindings.png' });
await page.locator('.keybinding-actions .primary').click();
await page.keyboard.press('Alt+x');
await page.waitForSelector('.command-palette');
check('キーバインドを変更してコマンドパレットを開ける', await page.locator('.command-palette').isVisible());
await page.screenshot({ path: OUT + 'shot-command-palette.png' });
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'キーバインド設定…' }).click();
await page.locator('.keybinding-row', { hasText: 'コマンドパレット' }).locator('select').selectOption('Ctrl-Shift-P');
await page.locator('.keybinding-actions .primary').click();
await page.getByRole('button', { name: '閉じる', exact: true }).click();

// --- 8c. Apalache backend ------------------------------------------------
if (healthState.apalache?.ok) {
  const apalacheTla = `---- MODULE ApalacheSpec ----\nEXTENDS Integers\n\nCONSTANT\n  \\* @type: Int;\n  Max\n\nVARIABLE\n  \\* @type: Int;\n  x\n\nInit == x = 0\nNext == x' = x + 1\nInv == x <= Max\n====\n`;
  const apalacheBugCfg = 'INIT Init\nNEXT Next\nINVARIANT Inv\nCONSTANT Max = 2\n';
  const apalacheOkCfg = 'INIT Init\nNEXT Next\nINVARIANT Inv\nCONSTANT Max = 100\n';
  await page.locator('input[type=file]').first().setInputFiles([
    { name: 'ApalacheSpec.tla', mimeType: 'text/plain', buffer: Buffer.from(apalacheTla) },
    { name: 'ApalacheBug.cfg', mimeType: 'text/plain', buffer: Buffer.from(apalacheBugCfg) },
    { name: 'ApalacheOk.cfg', mimeType: 'text/plain', buffer: Buffer.from(apalacheOkCfg) },
  ]);
  await page.waitForTimeout(800);
  await fileRow('ApalacheSpec.tla').hover();
  await fileRow('ApalacheSpec.tla').locator('button[title="検証対象にする"]').click();
  await fileRow('ApalacheBug.cfg').hover();
  await fileRow('ApalacheBug.cfg').locator('button[title="使用する設定にする"]').click();
  await page.getByRole('button', { name: /オプション/ }).click();
  await page.locator('.options-bar label', { hasText: 'プリセット' }).locator('select').selectOption('apalache');
  await page.waitForTimeout(200);
  const backendSelect = page.locator('.options-bar label', { hasText: '検証エンジン' }).locator('select');
  const apalachePresetOk = (await backendSelect.inputValue()) === 'apalache';
  const lengthInput = page.locator('.options-bar label', { hasText: '計算長' }).locator('input');
  await lengthInput.fill('5');
  check('Apalache プリセットと計算長を設定できる', apalachePresetOk && (await lengthInput.inputValue()) === '5');
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.getByRole('button', { name: /検証実行/ }).click();
  await page.waitForSelector('.result-card.error .mode-badge.apalache', { timeout: 120000 });
  const apalacheBugText = await page.locator('.result-card').innerText();
  check('Apalache で不変条件違反を検出する',
    /不変条件違反/.test(apalacheBugText) && /Apalache length 5/.test(apalacheBugText), apalacheBugText.split('\n')[0]);
  await page.getByRole('button', { name: /トレース/ }).click();
  await page.waitForTimeout(500);
  const apalacheSteps = await page.locator('.step-pill').count();
  check('Apalache の反例トレースを表示する', apalacheSteps === 4, `steps=${apalacheSteps}`);
  await page.screenshot({ path: OUT + 'shot-apalache.png' });
  await fileRow('ApalacheOk.cfg').hover();
  await fileRow('ApalacheOk.cfg').locator('button[title="使用する設定にする"]').click();
  await page.getByRole('button', { name: /検証実行/ }).click();
  await page.waitForSelector('.result-card.ok .mode-badge.apalache', { timeout: 120000 });
  const apalacheOkText = await page.locator('.result-card').innerText();
  check('Apalache の有界成功を分類する',
    /Apalache（有界・長さ上限）/.test(apalacheOkText) && /無制限の証明ではありません/.test(apalacheOkText),
    apalacheOkText.split('\n')[1] || apalacheOkText.split('\n')[0]);
  await page.getByRole('button', { name: /オプション/ }).click();
  await page.locator('.options-bar label', { hasText: '検証エンジン' }).locator('select').selectOption('tlc');
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
} else {
  console.log('SKIP Apalache E2E (image unavailable)');
}

// --- 8d. batch verification ----------------------------------------------
const batchTla = `---- MODULE Batch ----\nEXTENDS Integers\n\nVARIABLE x\n\nInit == x = 0\nNext == x < 3 /\\ x' = x + 1\nInv == x <= 3\nStrong == x <= 1\n====\n`;
const batchOkCfg = 'INIT Init\nNEXT Next\nINVARIANT Inv\nCHECK_DEADLOCK FALSE\n';
const batchBugCfg = 'INIT Init\nNEXT Next\nINVARIANT Strong\nCHECK_DEADLOCK FALSE\n';
await page.locator('input[type=file]').first().setInputFiles([
  { name: 'Batch.tla', mimeType: 'text/plain', buffer: Buffer.from(batchTla) },
  { name: 'BatchOk.cfg', mimeType: 'text/plain', buffer: Buffer.from(batchOkCfg) },
  { name: 'BatchBug.cfg', mimeType: 'text/plain', buffer: Buffer.from(batchBugCfg) },
]);
await page.waitForTimeout(700);
await page.getByRole('button', { name: /バッチ/ }).click();
await page.waitForSelector('.batch-modal');
check('バッチ検証モーダルが開く', await page.locator('.batch-modal').isVisible());
const allBatch = page.locator('.batch-toolbar input[type=checkbox]');
if (await allBatch.isChecked()) await allBatch.uncheck();
await page.locator('.batch-row', { hasText: 'BatchOk.cfg' }).locator('input[type=checkbox]').check();
await page.locator('.batch-row', { hasText: 'BatchBug.cfg' }).locator('input[type=checkbox]').check();
const profileOptions = await page.locator('.batch-row', { hasText: 'BatchOk.cfg' }).locator('select').nth(1).locator('option').count();
check('バッチでオプションプロファイルを選べる', profileOptions >= 4, `profiles=${profileOptions}`);
await page.locator('.batch-foot .primary').click();
await page.waitForSelector('.batch-status.ok', { timeout: 120000 });
await page.waitForSelector('.batch-status.error', { timeout: 120000 });
const batchStatuses = await page.locator('.batch-status').allInnerTexts();
const batchOkStatus = await page.locator('.batch-row', { hasText: 'BatchOk.cfg' }).locator('.batch-status').innerText();
const batchBugStatus = await page.locator('.batch-row', { hasText: 'BatchBug.cfg' }).locator('.batch-status').innerText();
check('バッチ結果マトリクスで成功と失敗を区別する',
  /^✓/.test(batchOkStatus) && /^✕/.test(batchBugStatus),
  batchStatuses.filter((t) => /^[✓✕]/.test(t)).join(' / '));
check('バッチ結果から個別の実行結果を開ける', (await page.locator('.batch-actions button').count()) === 2);
await page.screenshot({ path: OUT + 'shot-batch.png' });
await page.locator('.batch-foot').getByRole('button', { name: '閉じる', exact: true }).click();

// --- 9. export -------------------------------------------------------------
const zipPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'ZIP', exact: true }).click();
const zip = await zipPromise;
check('ZIP エクスポートが動作する', zip.suggestedFilename() === 'tlaplus-workspace.zip', zip.suggestedFilename());

// --- 10. persistence across reload ----------------------------------------
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const namesAfterReload = await page.locator('.file-item .file-name').allInnerTexts();
check('リロード後もワークスペースが保持される', namesAfterReload.includes('Main.tla'), namesAfterReload.join(', '));

await page.getByRole('button', { name: /履歴/ }).click();
await page.waitForTimeout(700);
const historyAfterReload = await page.locator('.history-item').count();
check('リロード後も実行履歴が保持される', historyAfterReload >= 4, `runs=${historyAfterReload}`);

// --- 11. textbook example course -----------------------------------------
async function verifySample(key) {
  const sample = SAMPLES[key];
  const files = [
    { name: sample.specName, content: sample.spec },
    { name: sample.cfgName, content: sample.cfg },
  ];
  const res = await page.request.post(new URL('/api/verify', APP_URL).toString(), {
    data: {
      files,
      main: sample.specName,
      cfg: sample.cfg,
      options: { backend: 'tlc', mode: 'bfs', workers: 2, timeoutSec: 60, memoryMb: 1024, diskMb: 1024, checkDeadlock: true },
    },
  });
  const text = await res.text();
  const events = text.split('\n\n').filter(Boolean)
    .map((b) => { try { return JSON.parse(b.replace(/^data: /, '')); } catch { return null; } })
    .filter(Boolean);
  return events.find((e) => e.type === 'result');
}

const checkedExampleIds = new Set();
for (const item of COURSE) {
  if (!item?.key || checkedExampleIds.has(item.key)) {
    check(`教材一覧 ${String(item?.key)}`, false, `duplicate or empty example id (${String(item?.key)})`);
    continue;
  }
  checkedExampleIds.add(item.key);
  const startedAt = Date.now();
  let result = null;
  let thrown = '';
  try {
    result = await verifySample(item.key);
  } catch (err) {
    thrown = String(err?.message || err);
  }
  const elapsed = Date.now() - startedAt;
  const verdict = checkExampleResult(item.expected, result);
  const stats = result?.stats || {};
  const jarHash = healthState?.versions?.tlaTools?.sha256 || 'unknown';
  const detail = [
    `id=${item.key}`, `expected=${item.expected}`, `actual=${verdict.actual}`,
    `states=${stats.distinct ?? '—'}`, `generated=${stats.generated ?? '—'}`, `depth=${stats.depth ?? '—'}`,
    `time=${elapsed}ms`, `jar=${jarHash.slice(0, 12)}`,
    ...(thrown ? [`error=${thrown}`] : []),
    ...(verdict.reason ? [`reason=${verdict.reason}`] : []),
  ].join(' ');
  console.log(`[tlc-example] ${detail}`);
  check(`教材 ${item.chapter} ${item.key} (${item.expected})`, verdict.ok, detail);
}
check('全教材が一覧から検査される（0件・重複なし）',
  COURSE.length > 0 && checkedExampleIds.size === COURSE.length,
  `checked=${checkedExampleIds.size}/${COURSE.length}`);

await page.locator('.course-btn').click();
await page.waitForSelector('.course-modal');
const resetBeforeCourse = page.locator('.course-toolbar button', { hasText: '進捗をリセット' });
if (await resetBeforeCourse.isEnabled()) await resetBeforeCourse.click();
await page.waitForTimeout(100);
const courseCards = await page.locator('.course-card').count();
check('例題コースに教科書例題が並ぶ', courseCards === COURSE.length, `cards=${courseCards}`);
const firstMeta = page.locator('.course-meta').first();
await firstMeta.locator('summary').first().click();
const metaText = await firstMeta.innerText();
check('例題の出所・ライセンス・制約を確認できる',
  /MIT/.test(metaText) && /出所未確認/.test(metaText) && /参考/.test(metaText) && /制約/.test(metaText),
  metaText.replace(/\n/g, ' | ').slice(0, 100));
const licenseDetails = firstMeta.locator('.course-license-text');
await licenseDetails.locator('summary').click();
check('例題のライセンス全文をUIで確認できる',
  /MIT License/.test(await licenseDetails.locator('pre').innerText()),
  (await licenseDetails.locator('pre').innerText()).slice(0, 48).replace(/\n/g, ' | '));
await page.screenshot({ path: OUT + 'shot-course.png' });
const diningCard = page.locator('.course-card', { hasText: '食事する哲学者：デッドロック' });
await diningCard.locator('.course-actions .primary').click();
await page.waitForSelector('.result-card.error .rc-outcome.deadlock', { timeout: 60000 });
const courseResultText = await page.locator('.result-card').innerText();
check('例題コースから読み込んで実行できる',
  /デッドロック/.test(courseResultText) && /DiningPhilosophers\.tla/.test(await page.locator('.pane.left').innerText()),
  courseResultText.split('\n')[0]);
await page.screenshot({ path: OUT + 'shot-dining-deadlock.png' });

await page.locator('.course-btn').click();
await page.waitForSelector('.course-modal');
const progressText = await page.locator('.course-progress-text').innerText();
const diningState = await page.locator('.course-card', { hasText: '食事する哲学者：デッドロック' }).locator('.course-state').innerText();
check('期待結果と一致した例題が完了になる', new RegExp(`完了 1 / ${COURSE.length}`).test(progressText) && /完了/.test(diningState),
  `${progressText} / ${diningState}`);
const nextText = await page.locator('.course-next').innerText();
check('次のおすすめ例題が表示される', /次のおすすめ/.test(nextText) && /状態と不変条件/.test(nextText), nextText.replace(/\n/g, ' | ').slice(0, 100));
const glossary = page.locator('.course-glossary');
await glossary.locator('summary').click();
const glossaryText = await glossary.innerText();
check('用語ミニ辞典が表示される', /不変条件/.test(glossaryText) && /デッドロック/.test(glossaryText) && /Apalache/.test(glossaryText));
await page.screenshot({ path: OUT + 'shot-course-progress.png' });

await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.course-btn');
await page.locator('.course-btn').click();
await page.waitForSelector('.course-modal');
const persistedProgress = await page.locator('.course-progress-text').innerText();
check('例題コースの進捗がリロード後も保持される', new RegExp(`完了 1 / ${COURSE.length}`).test(persistedProgress), persistedProgress);
await page.locator('.course-toolbar button', { hasText: '進捗をリセット' }).click();
const resetProgress = await page.locator('.course-progress-text').innerText();
check('例題コースの進捗をリセットできる', new RegExp(`完了 0 / ${COURSE.length}`).test(resetProgress), resetProgress);
await page.locator('.course-modal button', { hasText: '言語対比' }).click();
await page.waitForSelector('.comparison-modal');
const comparisonText = await page.locator('.comparison-modal').innerText();
check('C / PlusCal / TLA+ 対比ガイドが3言語を表示する',
  /C \/ PlusCal \/ TLA\+ 対比/.test(comparisonText) &&
  /手続き型コード/.test(comparisonText) && /抽象アルゴリズム/.test(comparisonText) && /状態の関係/.test(comparisonText) &&
  (await page.locator('.comparison-col').count()) === 3,
  comparisonText.replace(/\n/g, ' | ').slice(0, 120));
await page.locator('.comparison-guide-btn', { hasText: '2つの更新' }).click();
const comparisonSecond = await page.locator('.comparison-content').innerText();
check('対比ガイドを切り替えると原子的ステップの説明が変わる',
  /原子的/.test(comparisonSecond) && /x' = x \+ 1/.test(comparisonSecond),
  comparisonSecond.replace(/\n/g, ' | ').slice(0, 140));
await page.screenshot({ path: OUT + 'shot-language-comparison.png' });
await page.keyboard.press('Escape');
await page.waitForSelector('.comparison-modal', { state: 'detached' });

// --- 12. REPL / TLC debugger / LaTeX export --------------------------------
await page.getByRole('button', { name: 'REPL', exact: true }).click();
await page.waitForSelector('.repl-modal');
await page.waitForFunction(
  () => (document.querySelector('.repl-output')?.textContent || '').includes('[0m(tla+)') || (document.querySelector('.repl-output')?.textContent || '').includes('(tla+)'),
  null,
  { timeout: 30000 },
);
check('TLA+ REPL が起動する', /接続中/.test(await page.locator('.repl-badge').innerText()));
await page.locator('.repl-form input').fill('123456789 + 1');
await page.keyboard.press('Enter');
await page.waitForFunction(
  () => (document.querySelector('.repl-output')?.textContent || '').includes('123456790'),
  null,
  { timeout: 15000 },
);
check('REPL で TLA+ 定数式を評価できる', /123456790/.test(await page.locator('.repl-output').innerText()));
await page.screenshot({ path: OUT + 'shot-repl.png' });
await page.locator('.repl-modal .about-close').click();
await page.waitForSelector('.repl-modal', { state: 'detached' });

const texDownloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'TeX', exact: true }).click();
const texDownload = await texDownloadPromise;
const texPath = await texDownload.path();
const texContent = await fs.readFile(texPath, 'utf8');
check('LaTeX (.tex) をエクスポートできる',
  /^DiningPhilosophers\.tex$/.test(texDownload.suggestedFilename()) && /\\documentclass/.test(texContent),
  `${texDownload.suggestedFilename()} ${texContent.length} bytes`);

// Use a small spec without ASSUME so the first debugger stop exposes State/Trace.
const debugTla = `---- MODULE DebugSpec ----\nEXTENDS Integers\nVARIABLE x\nInit == x = 0\nNext == x' = x + 1\nInv == x <= 10\n====\n`;
await page.locator('input[type=file]').first().setInputFiles([
  { name: 'DebugSpec.tla', mimeType: 'text/plain', buffer: Buffer.from(debugTla) },
  { name: 'DebugSpec.cfg', mimeType: 'text/plain', buffer: Buffer.from('INIT Init\nNEXT Next\nINVARIANT Inv\n') },
]);
await page.waitForTimeout(700);
await fileRow('DebugSpec.tla').hover();
await fileRow('DebugSpec.tla').locator('button[title="検証対象にする"]').click();
await fileRow('DebugSpec.cfg').hover();
await fileRow('DebugSpec.cfg').locator('button[title="使用する設定にする"]').click();

await page.getByRole('button', { name: 'デバッグ', exact: true }).click();
await page.waitForSelector('.debug-modal');
await page.waitForSelector('.debug-location', { timeout: 60000 });
await page.waitForFunction(
  () => document.querySelectorAll('.debug-scope').length >= 2,
  null,
  { timeout: 15000 },
);
const debugText = await page.locator('.debug-modal').innerText();
check('TLC デバッガーが状態と変数を表示する',
  /State/.test(debugText) && /Trace/.test(debugText) && /DebugSpec\.tla/.test(await page.locator('.debug-location').innerText()),
  (await page.locator('.debug-location').innerText()).replace(/\n/g, ' | ').slice(0, 120));
await page.screenshot({ path: OUT + 'shot-debugger.png' });
await page.locator('.debug-toolbar button', { hasText: '次へ' }).click();
await page.waitForTimeout(1200);
const debugStatus = await page.locator('.debug-status').innerText();
check('TLC デバッガーでステップ実行できる',
  /停止中|終了/.test(debugStatus) && (await page.locator('.debug-error').count()) === 0,
  debugStatus);
await page.locator('.debug-modal .about-close').click();
await page.waitForSelector('.debug-modal', { state: 'detached' });

// --- 13. beginner learning: symbol palette / Unicode / hover / REPL basics ---
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const activeEditorText = async () => page.locator('.pane.left .cm-content:visible').first().innerText();
const readWorkspaceFile = async (name) => page.evaluate((n) => {
  const raw = JSON.parse(localStorage.getItem('tlaplus-studio.workspace.v2') || '{}');
  return (raw.files || []).find((f) => f.name === n)?.content || '';
}, name);
const tokenPosition = async (needle) => page.evaluate((text) => {
  const slots = [...document.querySelectorAll('.editor-slot')];
  const slot = slots.find((s) => getComputedStyle(s).display !== 'none');
  const root = slot?.querySelector('.cm-content');
  if (!root) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const idx = node.textContent.indexOf(text);
    if (idx >= 0) {
      const range = document.createRange();
      range.setStart(node, idx);
      range.setEnd(node, idx + text.length);
      const rects = range.getClientRects();
      const rect = rects[0] || range.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
  }
  return null;
}, needle);
const hoverToken = async (needle) => {
  const pos = await tokenPosition(needle);
  if (!pos) return null;
  await page.mouse.move(pos.x, pos.y);
  await page.waitForSelector('.cm-hover-card', { timeout: 4000 });
  return page.locator('.cm-hover-card').innerText();
};
const runCommand = async (label) => {
  await page.keyboard.press('Control+Shift+P');
  await page.waitForSelector('.command-palette');
  await page.locator('.command-input').fill(label);
  await page.waitForTimeout(120);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
};

// 13a. symbol palette: search, Unicode insertion, ASCII insertion and preference
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(450);
await page.getByRole('button', { name: '記号', exact: true }).click();
await page.waitForSelector('.palette-modal');
const paletteItems = await page.locator('.palette-item').count();
check('記号パレットが開き記号が一覧表示される', paletteItems > 30, `items=${paletteItems}`);
await page.locator('.palette-search').fill('論理和');
await page.waitForTimeout(150);
const filteredPalette = await page.locator('.palette-item').count();
check('記号パレットを日本語で検索できる', filteredPalette === 1 && /論理和/.test(await page.locator('.palette-item').innerText()), `filtered=${filteredPalette}`);
await page.locator('.palette-notation button', { hasText: 'Unicode' }).click();
await page.locator('.palette-item').first().click();
await page.waitForSelector('.palette-modal', { state: 'detached' });
await page.waitForTimeout(250);
const paletteDoc = await readWorkspaceFile('Counter.tla');
check('記号パレットからUnicode記号を挿入できる', paletteDoc.includes('∨'), paletteDoc.slice(0, 22));
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(350);
await page.getByRole('button', { name: '記号', exact: true }).click();
await page.waitForSelector('.palette-modal');
await page.locator('.palette-search').fill('和集合');
await page.locator('.palette-notation button', { hasText: 'ASCII' }).click();
await page.locator('.palette-item').first().click();
await page.waitForSelector('.palette-modal', { state: 'detached' });
await page.waitForTimeout(250);
const paletteAsciiDoc = await readWorkspaceFile('Counter.tla');
check('記号パレットからASCII記号を挿入できる', paletteAsciiDoc.includes('\\cup'), paletteAsciiDoc.slice(0, 22));

// 13b. Unicode display mode (non-destructive) and conversion commands
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(450);
const displayToggle = page.locator('.status-toggle');
check('Unicode表示の初期状態がオフ', /OFF/.test(await displayToggle.innerText()), await displayToggle.innerText());
await displayToggle.click();
await page.waitForTimeout(450);
const shownText = await activeEditorText();
const docDuringDisplay = await readWorkspaceFile('Counter.tla');
check('Unicode表示でASCII文書を記号表示に変換する',
  shownText.includes('⊆') && shownText.includes('≤') && shownText.includes('≜'),
  shownText.split('\n').find((l) => l.includes('⊆')) || '');
check('Unicode表示は文書内容を変更しない',
  docDuringDisplay.includes('\\subseteq') && docDuringDisplay.includes('==') && !docDuringDisplay.includes('⊆') && !docDuringDisplay.includes('≜'));
await page.screenshot({ path: OUT + 'shot-unicode-display.png' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.cm-editor', { timeout: 15000 });
await page.waitForTimeout(500);
check('Unicode表示の設定がリロード後も保持される',
  /ON/.test(await page.locator('.status-toggle').innerText()) && (await activeEditorText()).includes('⊆'));
await page.locator('.status-toggle').click();
await page.waitForTimeout(350);
check('Unicode表示をオフに戻せる', (await activeEditorText()).includes('\\subseteq'));
await page.locator('.pane.left .cm-content:visible').first().click();
await runCommand('Unicode記号に変換');
await page.waitForTimeout(350);
const convertedDoc = await readWorkspaceFile('Counter.tla');
check('コマンドで文書をUnicode記号に変換できる',
  convertedDoc.includes('⊆') && convertedDoc.includes('≜') && convertedDoc.includes('≤') && convertedDoc.trim().endsWith('===='),
  convertedDoc.slice(-30).replace(/\n/g, ' | '));
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok', { timeout: 60000 });
const convertedResult = await page.locator('.result-card').innerText();
check('Unicode変換後もTLCで同じ検証結果になる', /全状態探索完了/.test(convertedResult), convertedResult.split('\n')[0]);
await page.locator('.pane.left .cm-content:visible').first().click();
await runCommand('ASCII記号に正規化');
await page.waitForTimeout(350);
const normalizedDoc = await readWorkspaceFile('Counter.tla');
check('コマンドでUnicode記号をASCIIに正規化できる',
  normalizedDoc.includes('\\subseteq') && normalizedDoc.includes('==') && !normalizedDoc.includes('≜') && normalizedDoc.trim().endsWith('===='));

// 13c. rich hover on ASCII and Unicode operators + REPL handoff
const learnSpec = `---- MODULE LearnSpec ----
EXTENDS Integers
VARIABLE x
Init == x = 0
Next == (x < 3 ∧ x' = x + 1) ∨ (x > 0 ∧ x' = x - 1)
Inv == x ∈ 0..3
Logic == TRUE \\/ FALSE
Also == TRUE /\\ FALSE
Both ==
∧ (1 ∈ {1, 2})
∧ (2 ≤ 3)
\\* note ⇒
====
`;
await page.locator('input[type=file]').first().setInputFiles([
  { name: 'LearnSpec.tla', mimeType: 'text/plain', buffer: Buffer.from(learnSpec) },
  { name: 'LearnSpec.cfg', mimeType: 'text/plain', buffer: Buffer.from('INIT Init\nNEXT Next\nINVARIANT Inv\n') },
]);
await page.waitForTimeout(700);
await fileRow('LearnSpec.tla').hover();
await fileRow('LearnSpec.tla').locator('button[title="検証対象にする"]').click();
await fileRow('LearnSpec.cfg').hover();
await fileRow('LearnSpec.cfg').locator('button[title="使用する設定にする"]').click();
await page.waitForTimeout(900);
check('Unicode演算子を含む仕様でローカルLintエラーが出ない',
  (await page.locator('.cm-lintRange-error').count()) === 0,
  `errors=${await page.locator('.cm-lintRange-error').count()}`);
const orHover = await hoverToken('\\/');
check('Hoverで演算子のチュートリアルを表示する',
  Boolean(orHover) && /論理和/.test(orHover) && /TRUE/.test(orHover) && /FALSE/.test(orHover) && /Python/.test(orHover),
  (orHover || '').replace(/\n/g, ' | ').slice(0, 120));
const replTryButton = page.locator('.cm-hover-repl-btn');
check('HoverからREPLで試すボタンを表示する', (await replTryButton.count()) === 1);
if (await replTryButton.count()) {
  await replTryButton.click();
  await page.waitForSelector('.repl-modal', { timeout: 5000 });
  await page.waitForFunction(
    () => (document.querySelector('.repl-form input')?.value || '').includes('TRUE'),
    null, { timeout: 5000 },
  );
  check('Hoverの使用例がREPL入力欄に引き継がれる',
    (await page.locator('.repl-form input').inputValue()) === 'TRUE \\/ FALSE',
    await page.locator('.repl-form input').inputValue());
  await page.locator('.repl-modal .about-close').click();
  await page.waitForSelector('.repl-modal', { state: 'detached' });
}
await page.mouse.move(0, 0);
await page.waitForTimeout(250);
const andHover = await hoverToken('∧');
check('Unicode演算子のHoverも同じ辞典を引く',
  Boolean(andHover) && /論理積/.test(andHover) && /∧/.test(andHover));
await page.mouse.move(0, 0);
await page.waitForTimeout(250);
const setHover = await hoverToken('∈');
check('集合演算子のHoverで意味と対応表を表示する',
  Boolean(setHover) && /要素である/.test(setHover) && /集合/.test(setHover));
await page.mouse.move(0, 0);
await page.waitForTimeout(250);
const commentPos = await tokenPosition('⇒');
if (commentPos) {
  await page.mouse.move(commentPos.x, commentPos.y);
  await page.waitForTimeout(550);
}
check('コメント内ではHoverチュートリアルを表示しない',
  !commentPos || (await page.locator('.cm-hover-card').count()) === 0);

// format Unicode bullets in LearnSpec
await page.locator('.pane.left .cm-content:visible').first().click();
await runCommand('ドキュメントを整形');
await page.waitForTimeout(350);
const formattedLearn = await readWorkspaceFile('LearnSpec.tla');
check('Unicode bullet行を整形できる', formattedLearn.includes('\n  ∧ (1 ∈ {1, 2})'), formattedLearn.split('\n').slice(-5).join(' | '));

// verify Unicode spec with TLC (no host Java)
await page.getByRole('button', { name: /検証実行/ }).click();
await page.waitForSelector('.result-card.ok', { timeout: 60000 });
const unicodeResult = await page.locator('.result-card').innerText();
check('Unicode演算子を含む仕様をTLCで検証できる', /全状態探索完了/.test(unicodeResult), unicodeResult.split('\n')[0]);

// LaTeX export normalizes Unicode operators for tla2tex
const unicodeTexPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'TeX', exact: true }).click();
const unicodeTex = await unicodeTexPromise;
const unicodeTexPath = await unicodeTex.path();
const unicodeTexContent = await fs.readFile(unicodeTexPath, 'utf8');
check('Unicode仕様のLaTeXエクスポートが成功する',
  /^LearnSpec\.tex$/.test(unicodeTex.suggestedFilename()) && /\\documentclass/.test(unicodeTexContent),
  `${unicodeTex.suggestedFilename()} ${unicodeTexContent.length} bytes`);

// 13d. Unicode auto-input with undo and comment exclusion
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(450);
if ((await page.locator('.options-bar').count()) === 0) {
  await page.getByRole('button', { name: /オプション/ }).click();
}
await page.waitForSelector('.options-bar');
const autoInputLabel = page.locator('.options-bar label', { hasText: 'Unicode自動入力' });
await autoInputLabel.locator('input').check();
await page.locator('.pane.left .cm-content:visible').first().click();
await page.keyboard.press('Control+End');
await page.keyboard.type('\nAuto == TRUE \\/ ');
await page.waitForTimeout(350);
const autoConverted = await readWorkspaceFile('Counter.tla');
check('Unicode自動入力で\\/が∨に変換される',
  autoConverted.includes('Auto ≜ TRUE ∨ '), autoConverted.slice(-30).replace(/\n/g, ' | '));
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
const autoUndone = await readWorkspaceFile('Counter.tla');
check('Unicode自動入力をUndoするとASCII表記に戻る',
  autoUndone.includes('Auto ≜ TRUE \\/') && !autoUndone.includes('Auto ≜ TRUE ∨'), autoUndone.slice(-30).replace(/\n/g, ' | '));
await page.keyboard.type('\n\\* comment \\/ ');
await page.waitForTimeout(300);
const autoComment = await readWorkspaceFile('Counter.tla');
check('Unicode自動入力はコメント内を変換しない', autoComment.includes('\\* comment \\/ '));
await autoInputLabel.locator('input').uncheck();
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(350);

// 13e. Level 0 REPL exercises: all expressions work against tlc2.REPL
const replStartRes = await page.request.post(new URL('/api/repl/start', APP_URL).toString(), {
  data: { options: { memoryMb: 512 } },
});
const replStart = await replStartRes.json();
check('基礎演習用REPLセッションを起動できる', replStart.ok === true, JSON.stringify(replStart).slice(0, 120));
if (replStart.ok) {
  const sid = replStart.sessionId;
  let current = '';
  for (let i = 0; i < 50; i++) {
    await sleep(150);
    const r = await page.request.get(new URL(`/api/repl/poll?sessionId=${encodeURIComponent(sid)}`, APP_URL).toString());
    const d = await r.json();
    current = d.output || '';
    if (current.includes('(tla+)')) break;
  }
  const results = [];
  for (const lesson of REPL_LESSONS) {
    const before = current;
    await page.request.post(new URL('/api/repl/input', APP_URL).toString(), { data: { sessionId: sid, input: lesson.expression } });
    let actual = null;
    for (let i = 0; i < 50; i++) {
      await sleep(150);
      const r = await page.request.get(new URL(`/api/repl/poll?sessionId=${encodeURIComponent(sid)}`, APP_URL).toString());
      const d = await r.json();
      current = d.output || '';
      if (current !== before && stripAnsi(current.slice(before.length)).includes('(tla+)')) {
        actual = extractReplResult(before, current);
        break;
      }
    }
    results.push({ id: lesson.id, actual, expected: lesson.expected });
  }
  await page.request.post(new URL('/api/repl/close', APP_URL).toString(), { data: { sessionId: sid } });
  const allOk = results.every((r) => r.actual === r.expected);
  check('Level 0の10問すべてがREPLで期待結果になる', allOk,
    allOk ? '10/10' : results.map((r) => `${r.id}:${r.actual}/${r.expected}`).join(' '));
}

// 13f. Level 0 REPL course UI: progress, wrong/correct judgement, persistence, reset
await page.locator('.top-actions select').selectOption('counter');
await page.waitForTimeout(350);
await page.locator('.course-btn').click();
await page.waitForSelector('.course-modal');
await page.getByRole('button', { name: '基礎演習（REPL）', exact: true }).click();
await page.waitForSelector('.repl-course-modal');
await page.waitForFunction(
  () => /接続中/.test(document.querySelector('.repl-badge')?.textContent || ''),
  null, { timeout: 30000 },
);
check('基礎演習モーダルに10問が並ぶ',
  (await page.locator('.repl-lesson').count()) === REPL_LESSONS.length,
  `lessons=${await page.locator('.repl-lesson').count()}`);
await page.locator('.repl-exercise-input').fill('FALSE');
await page.getByRole('button', { name: '実行して判定' }).click();
await page.waitForSelector('.repl-feedback', { timeout: 15000 });
check('誤った結果では基礎演習が完了にならない',
  /異なります/.test(await page.locator('.repl-feedback').innerText()) &&
  /完了 0 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()),
  await page.locator('.repl-feedback').innerText());
await page.locator('.repl-exercise-input').fill('TRUE \\/ FALSE');
await page.getByRole('button', { name: '実行して判定' }).click();
await page.waitForFunction(
  () => /正解/.test(document.querySelector('.repl-feedback')?.textContent || ''),
  null, { timeout: 15000 },
);
check('正しい結果で基礎演習が完了になる',
  /完了 1 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()) &&
  (await page.locator('.repl-lesson.completed').count()) === 1,
  await page.locator('.repl-feedback').innerText());
check('完了後に次のおすすめ問題が表示される',
  /次のおすすめ/.test(await page.locator('.repl-course-modal .course-toolbar').innerText()),
  (await page.locator('.repl-course-modal .course-toolbar').innerText()).replace(/\n/g, ' | ').slice(0, 100));
await page.screenshot({ path: OUT + 'shot-repl-course.png' });
await page.locator('.repl-course-modal .about-close').click();
await page.waitForSelector('.repl-course-modal', { state: 'detached' });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.course-btn', { timeout: 15000 });
await page.locator('.course-btn').click();
await page.waitForSelector('.course-modal');
await page.getByRole('button', { name: '基礎演習（REPL）', exact: true }).click();
await page.waitForSelector('.repl-course-modal');
await page.waitForFunction(
  () => /接続中/.test(document.querySelector('.repl-badge')?.textContent || ''),
  null, { timeout: 30000 },
);
check('基礎演習の進捗がリロード後も保持される',
  /完了 1 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()),
  await page.locator('.repl-course-modal .course-progress-text').innerText());
await page.getByRole('button', { name: '進捗をリセット' }).click();
await page.waitForTimeout(200);
check('基礎演習の進捗を独立してリセットできる',
  /完了 0 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()) &&
  (await page.locator('.repl-lesson.completed').count()) === 0);
await page.locator('.repl-course-modal .about-close').click();
await page.waitForSelector('.repl-course-modal', { state: 'detached' });

// --- 14. D01/D02 REPL protocol, timeout and stale-response UI/API tests ---
const apiPostJson = async (path, data) => {
  const res = await page.request.post(new URL(path, APP_URL).toString(), { data });
  const json = await res.json().catch(() => ({}));
  return { status: res.status(), json };
};
const apiGetJson = async (path) => {
  const res = await page.request.get(new URL(path, APP_URL).toString());
  const json = await res.json().catch(() => ({}));
  return { status: res.status(), json };
};

// 14a. Server protocol API: offsets, ack, duplicate close, missing snapshot, slot recovery
{
  const started = await apiPostJson('/api/repl/start', { options: { memoryMb: 512 } });
  check('REPL API を起動できる', started.status === 200 && started.json.ok === true && typeof started.json.sessionId === 'string');
  let snapshot = null;
  if (started.json.sessionId) {
    const sid = started.json.sessionId;
    for (let i = 0; i < 50; i++) {
      await sleep(150);
      const p = await apiGetJson(`/api/repl/poll?sessionId=${encodeURIComponent(sid)}`);
      snapshot = p.json;
      if (snapshot.output && snapshot.output.trimEnd().endsWith('(tla+)')) break;
    }
    check('REPL poll が絶対オフセットと revision を返す',
      Number.isInteger(snapshot?.revision) && Number.isInteger(snapshot?.outputStart)
      && Number.isInteger(snapshot?.outputEnd)
      && snapshot.output.length === snapshot.outputEnd - snapshot.outputStart
      && snapshot.sessionId === sid && snapshot.alive === true,
      `rev=${snapshot?.revision} [${snapshot?.outputStart},${snapshot?.outputEnd}) len=${snapshot?.output?.length}`);
    const boundary = snapshot.outputEnd;
    const ack = await apiPostJson('/api/repl/input', { sessionId: sid, input: '1 + 1', requestId: 'e2e-proto-1' });
    check('REPL input が受理境界と requestId を返す',
      ack.status === 200 && ack.json.ok === true && ack.json.requestId === 'e2e-proto-1'
      && ack.json.acceptedAtOutputEnd === boundary && Number.isInteger(ack.json.acceptedRevision),
      JSON.stringify(ack.json));
    let fresh = '';
    for (let i = 0; i < 50; i++) {
      await sleep(150);
      const p = await apiGetJson(`/api/repl/poll?sessionId=${encodeURIComponent(sid)}`);
      snapshot = p.json;
      if (snapshot.outputStart <= boundary && snapshot.outputEnd > boundary) {
        const segment = snapshot.output.slice(boundary - snapshot.outputStart);
        if (segment.trimEnd().endsWith('(tla+)')) { fresh = segment; break; }
      }
    }
    check('REPL の受理後出力だけを切り出せる',
      fresh.trim() === '2\n(tla+)' && snapshot.output.length === snapshot.outputEnd - snapshot.outputStart,
      JSON.stringify(fresh));
    const close1 = await apiPostJson('/api/repl/close', { sessionId: sid });
    const close2 = await apiPostJson('/api/repl/close', { sessionId: sid });
    const missing = await apiGetJson(`/api/repl/poll?sessionId=${encodeURIComponent(sid)}`);
    check('REPL close は冪等で missing poll も同形を返す',
      close1.status === 200 && close1.json.ok === true
      && close2.status === 200 && close2.json.ok === true && close2.json.alreadyClosed === true
      && missing.status === 200 && missing.json.missing === true && missing.json.alive === false
      && missing.json.outputEnd === missing.json.outputStart,
      `${JSON.stringify(close2.json)} ${JSON.stringify(missing.json)}`);
    const restarted = await apiPostJson('/api/repl/start', { options: { memoryMb: 512 } });
    check('REPL close 後にセッション枠を再取得できる',
      restarted.status === 200 && restarted.json.ok === true && restarted.json.sessionId !== sid);
    if (restarted.json.sessionId) {
      await apiPostJson('/api/repl/close', { sessionId: restarted.json.sessionId });
    }
  }
}

let latestReplPoll = null;
const onReplPollResponse = async (res) => {
  if (!/\/api\/repl\/poll/.test(res.url())) return;
  try {
    const data = await res.json();
    if (data?.ok && !data.missing && typeof data.output === 'string') latestReplPoll = data;
  } catch { /* ignore */ }
};
page.on('response', onReplPollResponse);

async function openBasicCourseModal() {
  await page.locator('.course-btn').click();
  await page.waitForSelector('.course-modal');
  await page.getByRole('button', { name: '基礎演習（REPL）', exact: true }).click();
  await page.waitForSelector('.repl-course-modal');
  await page.waitForFunction(
    () => /接続中/.test(document.querySelector('.repl-badge')?.textContent || ''),
    null, { timeout: 30000 },
  );
  await page.waitForFunction(() => {
    const out = document.querySelector('.repl-exercise-output pre')?.textContent || '';
    return /\(tla\+\)/.test(out);
  }, null, { timeout: 15000 });
  for (let i = 0; i < 20 && !latestReplPoll?.output?.trimEnd().endsWith('(tla+)'); i++) await sleep(150);
}

// 14b. Stale poll response (lower revision) must not update UI state or score an attempt
{
  latestReplPoll = null;
  await openBasicCourseModal();
  const inputPattern = /\/api\/repl\/input$/;
  const pollPattern = /\/api\/repl\/poll(\?|$)/;
  let inputAcked = false;
  let staleSent = false;
  const staleInputRoute = async (route) => {
    if (!latestReplPoll) { await route.continue(); return; }
    const body = JSON.parse(route.request().postData() || '{}');
    const snap = latestReplPoll;
    inputAcked = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true, sessionId: snap.sessionId, requestId: body.requestId,
        acceptedAtOutputEnd: snap.outputEnd, acceptedRevision: snap.revision,
      }),
    });
  };
  const stalePollRoute = async (route) => {
    if (inputAcked && !staleSent && latestReplPoll) {
      staleSent = true;
      const snap = latestReplPoll;
      const fakeOutput = `${snap.output}TRUE\n(tla+) `;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true, sessionId: snap.sessionId, revision: Math.max(0, snap.revision - 1),
          outputStart: snap.outputStart, outputEnd: snap.outputStart + fakeOutput.length,
          output: fakeOutput, alive: true, exitCode: null,
        }),
      });
      return;
    }
    await route.continue();
  };
  await page.route(inputPattern, staleInputRoute);
  await page.route(pollPattern, stalePollRoute);
  await page.getByRole('button', { name: '実行して判定' }).click();
  await page.waitForFunction(() => /評価中/.test(document.querySelector('.repl-exercise-actions button.primary')?.textContent || ''), null, { timeout: 5000 });
  await page.waitForTimeout(900);
  check('古い poll 応答を UI 状態・採点に反映しない',
    staleSent && (await page.locator('.repl-feedback').count()) === 0
    && /完了 0 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()),
    `staleSent=${staleSent} progress=${await page.locator('.repl-course-modal .course-progress-text').innerText()}`);
  await page.unroute(inputPattern, staleInputRoute);
  await page.unroute(pollPattern, stalePollRoute);
  await page.locator('.repl-course-modal .about-close').click();
  await page.waitForSelector('.repl-course-modal', { state: 'detached' });
}

// 14c. Timeout UI/API combination: fake an accepted input that never produces a prompt
{
  latestReplPoll = null;
  await openBasicCourseModal();
  const inputPattern = /\/api\/repl\/input$/;
  const timeoutInputRoute = async (route) => {
    if (!latestReplPoll) { await route.continue(); return; }
    const body = JSON.parse(route.request().postData() || '{}');
    const snap = latestReplPoll;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true, sessionId: snap.sessionId, requestId: body.requestId,
        acceptedAtOutputEnd: snap.outputEnd, acceptedRevision: snap.revision,
      }),
    });
  };
  await page.route(inputPattern, timeoutInputRoute);
  await page.getByRole('button', { name: '実行して判定' }).click();
  await page.waitForFunction(
    () => /タイムアウト/.test(document.querySelector('.repl-error')?.textContent || ''),
    null, { timeout: 25000 },
  );
  check('REPL タイムアウト後に誤判定せずエラー表示する',
    /タイムアウト/.test(await page.locator('.repl-error').innerText())
    && (await page.locator('.repl-feedback').count()) === 0
    && (await page.locator('.repl-lesson.completed').count()) === 0
    && /完了 0 \/ 10/.test(await page.locator('.repl-course-modal .course-progress-text').innerText()),
    await page.locator('.repl-error').innerText());
  await page.unroute(inputPattern, timeoutInputRoute);
  await page.locator('.repl-course-modal .about-close').click();
  await page.waitForSelector('.repl-course-modal', { state: 'detached' });
}
page.off('response', onReplPollResponse);

check('ブラウザコンソールエラーなし', consoleErrors.length === 0 && badResponses.length === 0,
  `${consoleErrors.slice(0, 3).join(' / ')} || HTTP: ${badResponses.slice(0, 3).join(' / ')}`);

await browser.close();

const failed = results.filter((r) => !r.ok);
await fs.writeFile(OUT + 'results.json', JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
