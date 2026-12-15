import net from 'node:net';

/**
 * Minimal Debug Adapter Protocol client over a Unix domain socket.
 * TLC's -debugger speaks DAP over TCP; the sandbox bridges it to a Unix socket
 * in /work so containers can keep --network none.
 */
export class DapClient {
  constructor(socketPath, { onEvent = null, onClose = null } = {}) {
    this.socketPath = socketPath;
    this.onEvent = onEvent;
    this.onClose = onClose;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.seq = 1;
    this.pending = new Map();
    this.closed = false;
  }

  connect(timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve, reject) => {
      const attempt = () => {
        if (this.closed) return reject(new Error('DAP client closed'));
        const socket = net.connect(this.socketPath);
        let connected = false;
        socket.once('connect', () => {
          connected = true;
          this.socket = socket;
          this.buffer = Buffer.alloc(0);
          socket.on('data', (chunk) => this._onData(chunk));
          socket.on('close', () => this._handleClose());
          socket.on('error', () => {});
          resolve();
        });
        socket.once('error', (err) => {
          if (connected) return;
          socket.destroy();
          if (Date.now() >= deadline) reject(new Error(`DAP connect failed: ${err.message}`));
          else setTimeout(attempt, 100);
        });
      };
      attempt();
    });
  }

  _write(message) {
    if (!this.socket || this.socket.destroyed) throw new Error('DAP socket is closed');
    const json = JSON.stringify(message);
    const frame = `Content-Length: ${Buffer.byteLength(json, 'utf8')}\r\n\r\n${json}`;
    this.socket.write(frame, 'utf8');
  }

  request(command, args = {}) {
    if (this.closed || !this.socket) return Promise.reject(new Error('DAP client is closed'));
    const seq = this.seq++;
    const message = { seq, type: 'request', command, arguments: args };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        reject(new Error(`DAP request timeout: ${command}`));
      }, 30000);
      this.pending.set(seq, { resolve, reject, timer, command });
      try {
        this._write(message);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(seq);
        reject(err);
      }
    });
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const idx = this.buffer.indexOf('\r\n\r\n');
      if (idx < 0) break;
      const head = this.buffer.slice(0, idx).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(head);
      if (!match) {
        this.buffer = this.buffer.slice(idx + 4);
        continue;
      }
      const length = Number(match[1]);
      if (this.buffer.length < idx + 4 + length) break;
      const body = this.buffer.slice(idx + 4, idx + 4 + length).toString('utf8');
      this.buffer = this.buffer.slice(idx + 4 + length);
      let message;
      try { message = JSON.parse(body); } catch { continue; }
      this._handleMessage(message);
    }
  }

  _handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'response') {
      const entry = this.pending.get(message.request_seq);
      if (!entry) return;
      this.pending.delete(message.request_seq);
      clearTimeout(entry.timer);
      if (message.success) entry.resolve(message);
      else entry.reject(new Error(message.message || message.body?.error?.format || `${entry.command} failed`));
      return;
    }
    if (message.type === 'event') {
      this.onEvent?.(message.event, message.body || {});
      return;
    }
    if (message.type === 'request') {
      // The TLC debug adapter currently does not send reverse requests, but
      // answer with a failure instead of leaving it hanging.
      try {
        this._write({ seq: this.seq++, type: 'response', request_seq: message.seq, success: false, command: message.command, message: 'unsupported' });
      } catch { /* ignore */ }
    }
  }

  _handleClose() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('DAP connection closed'));
    }
    this.pending.clear();
    this.onClose?.();
  }

  close() {
    this.closed = true;
    try { this.socket?.destroy(); } catch { /* ignore */ }
  }
}
