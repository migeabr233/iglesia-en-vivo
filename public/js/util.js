/* Utilidades de dibujo, color, texto y matemática. Espacio de nombres global: GG */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});

  const FONT = '"DejaVu Sans", "Liberation Sans", "Noto Sans", Arial, "Noto Color Emoji", sans-serif';
  const FONT_TITLE = '"DejaVu Sans Condensed", "Liberation Sans Narrow", "Arial Narrow", "DejaVu Sans", "Noto Color Emoji", sans-serif';
  const MIN_FONT = 32;

  const U = {
    FONT,
    FONT_TITLE,
    MIN_FONT,

    /** Fuente con tamaño mínimo de 32 px (legible en celular). */
    font(size, weight, family) {
      return `${weight || 'bold'} ${Math.max(MIN_FONT, Math.round(size))}px ${family || FONT}`;
    },

    clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    rand(a, b) { return a + Math.random() * (b - a); },
    randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
    pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    easeOutQuad(t) { return 1 - (1 - t) * (1 - t); },
    easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    easeOutBack(t) {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },

    /** Hash FNV-1a 32 bits (misma persona = mismo muñequito). */
    hash(str) {
      let h = 0x811c9dc5;
      const s = String(str);
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return h >>> 0;
    },

    /** Generador pseudoaleatorio con semilla (mulberry32). */
    rng(seed) {
      let a = seed >>> 0;
      return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    hexToRgb(hex) {
      let h = String(hex).replace('#', '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16) || 0;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    },

    rgb(r, g, b, a) {
      return a == null ? `rgb(${r | 0},${g | 0},${b | 0})` : `rgba(${r | 0},${g | 0},${b | 0},${a})`;
    },

    mix(hexA, hexB, t, alpha) {
      const a = U.hexToRgb(hexA);
      const b = U.hexToRgb(hexB);
      return U.rgb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, alpha);
    },

    /** Aclara (f>0) u oscurece (f<0) un color. */
    shade(hex, f) {
      const c = U.hexToRgb(hex);
      const t = f < 0 ? 0 : 255;
      const p = Math.abs(f);
      return U.rgb(c[0] + (t - c[0]) * p, c[1] + (t - c[1]) * p, c[2] + (t - c[2]) * p);
    },

    alpha(hex, a) {
      const c = U.hexToRgb(hex);
      return U.rgb(c[0], c[1], c[2], a);
    },

    makeCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(w));
      c.height = Math.max(1, Math.ceil(h));
      return c;
    },

    roundRect(ctx, x, y, w, h, r) {
      const rr = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + w - rr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
      ctx.lineTo(x + w, y + h - rr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      ctx.lineTo(x + rr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
    },

    /** Texto con contorno oscuro (legible sobre cualquier fondo). */
    outlineText(ctx, text, x, y, opt) {
      const o = opt || {};
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      if (o.font) ctx.font = o.font;
      ctx.textAlign = o.align || 'left';
      ctx.textBaseline = o.baseline || 'alphabetic';
      ctx.lineWidth = o.lw == null ? 8 : o.lw;
      ctx.strokeStyle = o.stroke || '#10121f';
      if (ctx.lineWidth > 0) ctx.strokeText(text, x, y);
      ctx.fillStyle = o.fill || '#ffffff';
      ctx.fillText(text, x, y);
    },

    graphemes(s) {
      if (!s) return [];
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        if (!U._seg) U._seg = new Intl.Segmenter('es', { granularity: 'grapheme' });
        const out = [];
        for (const x of U._seg.segment(s)) out.push(x.segment);
        return out;
      }
      return Array.from(s);
    },

    /** Corta el texto con "…" para que quepa en maxW. */
    ellipsize(ctx, text, maxW) {
      if (ctx.measureText(text).width <= maxW) return text;
      const g = U.graphemes(text);
      let lo = 0;
      let hi = g.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(g.slice(0, mid).join('') + '…').width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return g.slice(0, lo).join('').trimEnd() + '…';
    },

    /**
     * Parte el texto en renglones de ancho maxW.
     * indent = espacio ocupado al principio del primer renglón (para el nombre).
     */
    wrap(ctx, text, maxW, maxLines, indent) {
      const words = String(text).split(/\s+/).filter(Boolean);
      const lines = [];
      let line = '';
      let avail = maxW - (indent || 0);
      const push = () => {
        lines.push(line);
        line = '';
        avail = maxW;
      };
      for (let wi = 0; wi < words.length; wi++) {
        let w = words[wi];
        const test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width <= avail) {
          line = test;
          continue;
        }
        if (line) push();
        // palabra más larga que el renglón: se parte por letras
        while (ctx.measureText(w).width > avail) {
          const g = U.graphemes(w);
          let k = g.length - 1;
          while (k > 1 && ctx.measureText(g.slice(0, k).join('')).width > avail) k--;
          line = g.slice(0, k).join('');
          push();
          w = g.slice(k).join('');
          if (lines.length >= maxLines) break;
        }
        line = w;
        if (lines.length >= maxLines) break;
      }
      if (line && lines.length < maxLines) lines.push(line);
      if (lines.length > maxLines) lines.length = maxLines;
      // ¿quedó texto sin mostrar? -> "…"
      const shown = lines.join(' ').replace(/\s+/g, '').length;
      const total = String(text).replace(/\s+/g, '').length;
      if (shown < total && lines.length) {
        const i = lines.length - 1;
        const w = i === 0 ? maxW - (indent || 0) : maxW;
        lines[i] = U.ellipsize(ctx, lines[i] + '…', w);
      }
      return lines;
    },

    /** Resorte amortiguado sencillo. */
    spring(s, dt, k, d) {
      const a = -k * s.x - d * s.v;
      s.v += a * dt;
      s.x += s.v * dt;
    },

    fmtNum(n) {
      return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
  };

  /** Grupo de objetos reutilizables (sin crear basura cada cuadro). */
  class Pool {
    constructor(factory, max) {
      this.items = [];
      this.factory = factory;
      this.max = max || 500;
    }
    get() {
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (!it.active) {
          it.active = true;
          return it;
        }
      }
      if (this.items.length >= this.max) return null;
      const it = this.factory();
      it.active = true;
      this.items.push(it);
      return it;
    }
    each(fn) {
      for (let i = 0; i < this.items.length; i++) if (this.items[i].active) fn(this.items[i]);
    }
    clear() {
      for (let i = 0; i < this.items.length; i++) this.items[i].active = false;
    }
    count() {
      let n = 0;
      for (let i = 0; i < this.items.length; i++) if (this.items[i].active) n++;
      return n;
    }
  }

  U.Pool = Pool;
  GG.U = U;
})();
