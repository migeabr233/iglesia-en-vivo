/* Conexión WebSocket con reconexión automática. */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});

  class Net {
    constructor(role, onMessage, onState, extraQuery) {
      this.role = role;
      this.onMessage = onMessage;
      this.onState = onState || function () {};
      this.extraQuery = extraQuery || '';
      this.ws = null;
      this.connected = false;
      this.retry = 0;
      this.timer = null;
      this.onOpenHook = null;
    }

    url() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = location.host || '127.0.0.1:8090';
      return `${proto}//${host}/ws?role=${encodeURIComponent(this.role)}${this.extraQuery}`;
    }

    connect() {
      clearTimeout(this.timer);
      let ws;
      try {
        ws = new WebSocket(this.url());
      } catch (e) {
        this._schedule();
        return;
      }
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this.retry = 0;
        this.onState(true);
        if (this.onOpenHook) this.onOpenHook();
      };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        try {
          this.onMessage(m);
        } catch (err) {
          console.error('Error procesando mensaje', m && m.type, err);
        }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.connected = false;
        this.onState(false);
        this._schedule();
      };
      ws.onerror = () => { /* onclose se encarga */ };
    }

    _schedule() {
      clearTimeout(this.timer);
      const delay = Math.min(5000, 600 + this.retry * 700);
      this.retry++;
      this.timer = setTimeout(() => this.connect(), delay);
    }

    send(obj) {
      if (this.ws && this.ws.readyState === 1) {
        this.ws.send(JSON.stringify(obj));
        return true;
      }
      return false;
    }
  }

  GG.Net = Net;
})();
