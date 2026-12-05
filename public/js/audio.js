/* Sonido de la iglesia: todo con Web Audio API, sin archivos externos,
 * salvo el sermón MP3 (voz de IA) que se reproduce con un <audio>. */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});

  const DEF = { enabled: true, master: 0.8, organ: 0.4, bell: 0.5, ding: 0.5, drum: 0.45, applause: 0.5, sermon: 0.9, sfx: 0.5 };
  const BUSES = ['organ', 'bell', 'ding', 'drum', 'applause', 'sermon', 'sfx'];

  class AudioEngine {
    constructor(cfg) {
      this.cfg = Object.assign({}, DEF, cfg || {});
      this.ctx = null;
      this.buses = {};
      this.enabled = this.cfg.enabled !== false;
      this._organTimer = null;
      this._sermonEl = null;
    }

    _ensure() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.cfg.master;
      this.master.connect(this.ctx.destination);
      for (const b of BUSES) {
        const g = this.ctx.createGain();
        g.gain.value = this.cfg[b] != null ? this.cfg[b] : 0.5;
        g.connect(this.master);
        this.buses[b] = g;
      }
      return this.ctx;
    }

    unlock() {
      const ctx = this._ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (!on) this.stopOrgan();
    }

    _tone(freq, dur, bus, type, vol, when) {
      const ctx = this._ensure();
      if (!ctx || !this.enabled) return;
      const t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol || 0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(this.buses[bus] || this.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    }

    _noise(dur, bus, vol, filterFreq) {
      const ctx = this._ensure();
      if (!ctx || !this.enabled) return;
      const t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = filterFreq || 1200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(this.buses[bus] || this.master);
      src.start(t);
    }

    /** Campana de iglesia. */
    bell() {
      this._tone(523, 1.6, 'bell', 'sine', 0.5);
      this._tone(784, 1.2, 'bell', 'sine', 0.3, 0.02);
      this._tone(1046, 0.9, 'bell', 'sine', 0.18, 0.04);
    }

    /** Ding suave al entrar alguien. */
    ding() { this._tone(880, 0.5, 'ding', 'sine', 0.25); this._tone(1318, 0.4, 'ding', 'sine', 0.15, 0.05); }

    /** Tambor de la banda. */
    drum() {
      const ctx = this._ensure();
      if (!ctx || !this.enabled) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g);
      g.connect(this.buses.drum);
      o.start(t);
      o.stop(t + 0.25);
    }

    /** Acorde de órgano (alabanza / gozo). */
    organChord() {
      const notes = [262, 330, 392, 523];
      notes.forEach((f, i) => this._tone(f, 1.8, 'organ', 'triangle', 0.12, i * 0.01));
    }

    startOrgan() {
      if (this._organTimer) return;
      this.organChord();
      this._organTimer = setInterval(() => this.organChord(), 2000);
    }

    stopOrgan() {
      if (this._organTimer) { clearInterval(this._organTimer); this._organTimer = null; }
    }

    applause(seconds) {
      const ctx = this._ensure();
      if (!ctx || !this.enabled) return;
      const n = Math.floor((seconds || 2) * 8);
      for (let i = 0; i < n; i++) {
        setTimeout(() => this._noise(0.06, 'applause', 0.12 + Math.random() * 0.15, 900 + Math.random() * 2200), i * 120);
      }
    }

    /** Sermón con voz de IA (archivo MP3). Devuelve el elemento <audio>. */
    sermon(file, on) {
      if (!this._sermonEl) {
        this._sermonEl = new Audio(file);
        this._sermonEl.preload = 'auto';
      }
      this._sermonEl.volume = this.cfg.sermon != null ? this.cfg.sermon : 0.9;
      if (on) {
        this.unlock();
        this._sermonEl.play().catch(() => {});
      } else {
        this._sermonEl.pause();
      }
      return this._sermonEl;
    }

    sermonPlaying() {
      return !!(this._sermonEl && !this._sermonEl.paused);
    }
  }

  GG.AudioEngine = AudioEngine;
})();
