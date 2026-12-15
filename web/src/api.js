export async function translateWorkspace(files, main) {
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files, main }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

export async function lintWorkspace(files, main) {
  const res = await fetch('/api/lint', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files, main }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

export async function evaluate({ files, main, cfg, expression }) {
  const res = await fetch('/api/eval', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files, main, cfg, expression }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/**
 * Stream TLC execution events. Returns a function that aborts the run.
 * onEvent receives { type: 'status'|'log'|'translated'|'result', ... }.
 */
export function verify({ files, main, cfg, options }, onEvent) {
  const controller = new AbortController();
  (async () => {
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ files, main, cfg, options }),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      onEvent({ type: 'result', ok: false, stage: 'server', error: data.error || `HTTP ${res.status}` });
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        for (const line of block.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            onEvent(JSON.parse(line.slice(6)));
          } catch {
            // ignore malformed frame
          }
        }
      }
    }
  })().catch((err) => {
    if (err?.name === 'AbortError') onEvent({ type: 'aborted' });
    else onEvent({ type: 'result', ok: false, stage: 'client', error: String(err?.message || err) });
  });
  return () => controller.abort();
}

export async function exportLatex({ files, main }) {
  const res = await fetch('/api/export-latex', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ files, main }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.output || `HTTP ${res.status}`);
  return data;
}
