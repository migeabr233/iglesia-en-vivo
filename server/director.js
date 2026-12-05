'use strict';
/**
 * DIRECTOR DE MODOS DEL CULTO
 * Rota los 5 modos en orden (Prédica → Alabanza → Gozo → Lectura → Oración),
 * sin repetir el mismo dos veces seguidas. El host puede cambiar el modo
 * a mano desde el panel en cualquier momento, y el chat puede pedir
 * Alabanza ("canta") u Oración ("ora") con comandos.
 */
const { rand, pick } = require('./util');

const LABELS = {
  predica: 'Prédica',
  alabanza: 'Alabanza',
  gozo: 'Gozo',
  lectura: 'Lectura de la Biblia',
  oracion: 'Oración'
};

const KINDS = Object.keys(LABELS);

class Director {
  constructor(game) {
    this.g = game;
    this.current = null; // { kind, remaining, duration }
    this.last = null;
    this.nextIn = 0;
    this._startFirst();
  }

  get cfg() { return this.g.cfg.modes; }

  _duration(kind) {
    const d = (this.cfg.durations || {})[kind];
    return d != null && Number(d) > 0 ? Number(d) : 60;
  }

  _startFirst() {
    const first = (this.cfg.order && this.cfg.order[0]) || 'predica';
    this._begin(first, true);
  }

  _begin(kind, initial) {
    const dur = this._duration(kind);
    this.current = { kind, remaining: dur, duration: dur, elapsed: 0 };
    this.last = kind;
    this.g.emitMsg({
      type: 'mode', phase: 'start', kind, label: LABELS[kind],
      remaining: dur, duration: dur, initial: !!initial
    });
    this.g.panelDirty = true;
  }

  isActive(kind) { return !!this.current && (!kind || this.current.kind === kind); }

  publicState() {
    const c = this.current;
    if (!c) return null;
    return { kind: c.kind, label: LABELS[c.kind], remaining: Math.max(0, c.remaining), duration: c.duration };
  }

  tick(dt) {
    const c = this.current;
    if (!c) return;
    c.remaining -= dt;
    c.elapsed += dt;
    if (c.remaining <= 0) {
      if (!this.cfg.autoRotate) {
        // Modo fijo: se queda, pero se reinicia el temporizador para el versículo/frase.
        c.remaining = this._duration(c.kind);
        c.elapsed = 0;
        return;
      }
      this._next();
    }
  }

  _next() {
    const order = (this.cfg.order && this.cfg.order.length ? this.cfg.order : KINDS);
    const idx = order.indexOf(this.last);
    const kind = order[(idx + 1) % order.length] || order[0];
    this.g.emitMsg({ type: 'mode', phase: 'end', kind: this.last, label: LABELS[this.last] });
    this._begin(kind, false);
  }

  /** Cambio manual desde el panel. */
  manual(kind) {
    if (!LABELS[kind]) return false;
    if (this.current && this.current.kind === kind) return true;
    if (this.current) this.g.emitMsg({ type: 'mode', phase: 'end', kind: this.current.kind, label: LABELS[this.current.kind] });
    this._begin(kind, false);
    return true;
  }

  /** Un comando del chat pidió un modo (cantar -> alabanza, orar -> oración). */
  request(kind) {
    if (!LABELS[kind]) return false;
    if (this.current && this.current.kind === kind) return false;
    return this.manual(kind);
  }

  cancel() { /* el culto no se cancela; solo se usa en resetRound */ }
}

module.exports = { Director, KINDS, LABELS };
