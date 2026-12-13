import { Unzip, UnzipInflate, strFromU8 } from 'fflate';

const MAX_FILES = 100;
const MAX_TOTAL = 5_000_000;
const MAX_FILE = 1_000_000;

function extract(bytes) {
  const entries = [];
  let total = 0;
  let aborted = false;

  const unzipper = new Unzip();
  unzipper.register(UnzipInflate);

  unzipper.onfile = (entry) => {
    const base = entry.name.split('/').pop();
    const skip = !base || base.startsWith('.') || !/\.(tla|cfg)$/i.test(base);
    if (skip || entries.length >= MAX_FILES || (entry.size && entry.size > MAX_FILE)) {
      // Do not start decompression for skipped/oversized entries.
      return;
    }
    const chunks = [];
    let size = 0;
    entry.ondata = (err, chunk, final) => {
      if (aborted) return;
      if (err) {
        aborted = true;
        throw err;
      }
      size += chunk.length;
      total += chunk.length;
      if (size > MAX_FILE || total > MAX_TOTAL) {
        aborted = true;
        try { entry.terminate?.(); } catch { /* ignore */ }
        throw new Error('展開後のサイズが上限を超えました');
      }
      chunks.push(chunk);
      if (final) {
        const merged = new Uint8Array(size);
        let offset = 0;
        for (const part of chunks) {
          merged.set(part, offset);
          offset += part.length;
        }
        entries.push({ name: base, content: strFromU8(merged) });
      }
    };
    entry.start();
  };

  unzipper.push(bytes, false);
  unzipper.push(new Uint8Array(0), true);
  if (aborted) throw new Error('ZIP の展開を中断しました');
  return entries;
}

self.onmessage = (event) => {
  try {
    const entries = extract(new Uint8Array(event.data.buffer));
    self.postMessage({ ok: true, entries });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err?.message || err) });
  }
};
