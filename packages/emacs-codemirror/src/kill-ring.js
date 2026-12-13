/**
 * DOM-independent Emacs-style kill ring.
 */
export class KillRing {
  constructor(limit = 20) {
    this.limit = Math.max(1, limit);
    this.entries = [];
  }

  push(text, append = false) {
    if (!text) return;
    if (append && this.entries.length > 0) {
      this.entries[this.entries.length - 1] += text;
    } else {
      this.entries.push(text);
    }
    while (this.entries.length > this.limit) this.entries.shift();
  }

  current() {
    return this.entries.length > 0 ? this.entries[this.entries.length - 1] : null;
  }

  get size() {
    return this.entries.length;
  }

  clear() {
    this.entries = [];
  }
}

export function createKillRing(options = {}) {
  return new KillRing(options.limit);
}

// Shared by default, matching Emacs' global kill ring across buffers.
export const sharedKillRing = new KillRing();
