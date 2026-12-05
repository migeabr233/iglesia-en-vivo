/* Partículas reutilizables (confeti, corazones, zzz, notas, humo, polvo), lluvia y gritos flotantes. */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});
  const U = GG.U;
  const L = GG.L;

  const CONFETTI = ['#e63946', '#ffd23f', '#06d6a0', '#3a86ff', '#ff006e', '#8338ec', '#fb5607', '#ffffff'];
  const NOTE_C = ['#ff006e', '#ffbe0b', '#3a86ff', '#06d6a0', '#ffffff'];

  function heart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.45, y - s * 1.05, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.45, y - s * 1.05, x + s, y - s * 0.4, x, y + s * 0.35);
    ctx.fill();
  }

  function note(ctx, x, y, s, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.55, s * 0.4, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + s * 0.5, y - 2);
    ctx.lineTo(x + s * 0.5, y - s * 1.6);
    ctx.quadraticCurveTo(x + s * 1.1, y - s * 1.2, x + s * 0.9, y - s * 0.7);
    ctx.stroke();
  }

  class Effects {
    constructor() {
      this.parts = new U.Pool(() => ({ active: false }), 900);
      this.floats = new U.Pool(() => ({ active: false }), 18);
      this.drops = [];
      for (let i = 0; i < 260; i++) this.drops.push({ x: Math.random() * L.W, y: Math.random() * L.H, v: 900 + Math.random() * 500, l: 18 + Math.random() * 18 });
      this.rain = 0;
    }

    _p(kind, x, y, vx, vy, life, extra) {
      const p = this.parts.get();
      if (!p) return null;
      p.kind = kind;
      p.x = x;
      p.y = y;
      p.vx = vx;
      p.vy = vy;
      p.life = life;
      p.age = 0;
      p.rot = Math.random() * 6.28;
      p.vr = (Math.random() - 0.5) * 10;
      p.size = 10;
      p.color = '#fff';
      p.g = 0;
      if (extra) Object.assign(p, extra);
      return p;
    }

    confetti(n, x, y) {
      const count = n || 150;
      for (let i = 0; i < count; i++) {
        const px = x == null ? Math.random() * L.W : x + (Math.random() - 0.5) * 120;
        const py = y == null ? L.TOP.h - 20 - Math.random() * 200 : y;
        this._p('confetti', px, py, (Math.random() - 0.5) * 240, y == null ? 100 + Math.random() * 200 : -300 - Math.random() * 400, 3.2 + Math.random(), {
          color: CONFETTI[i % CONFETTI.length], size: 10 + Math.random() * 10, g: 420
        });
      }
    }

    hearts(x, y, n) {
      for (let i = 0; i < (n || 3); i++) {
        this._p('heart', x + (Math.random() - 0.5) * 40, y, (Math.random() - 0.5) * 40, -120 - Math.random() * 80, 1.3, { color: i % 2 ? '#ff4d6d' : '#ff8fab', size: 12 + Math.random() * 8 });
      }
    }

    zzz(x, y) {
      this._p('zzz', x, y, 18 + Math.random() * 10, -40, 2.2, { size: 32 });
    }

    note(x, y) {
      this._p('note', x, y, (Math.random() - 0.5) * 60, -90 - Math.random() * 40, 1.8, { color: NOTE_C[Math.floor(Math.random() * NOTE_C.length)], size: 14 + Math.random() * 6 });
    }

    smoke(x, y) {
      this._p('smoke', x, y, -40 - Math.random() * 30, -20 - Math.random() * 20, 1.4, { size: 10 + Math.random() * 6, color: 'rgba(90,90,100,' });
    }

    dust(x, y, n) {
      for (let i = 0; i < (n || 8); i++) {
        this._p('smoke', x + (Math.random() - 0.5) * 60, y, (Math.random() - 0.5) * 160, -60 - Math.random() * 80, 0.9, { size: 10 + Math.random() * 10, color: 'rgba(150,120,90,' });
      }
    }

    sparkle(x, y, n) {
      for (let i = 0; i < (n || 10); i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 80 + Math.random() * 160;
        this._p('spark', x, y, Math.cos(a) * v, Math.sin(a) * v, 0.8, { color: CONFETTI[i % CONFETTI.length], size: 6 + Math.random() * 5 });
      }
    }

    splash(x, y) {
      for (let i = 0; i < 6; i++) this._p('spark', x, y, (Math.random() - 0.5) * 140, -100 - Math.random() * 120, 0.6, { color: '#a9d6ff', size: 4, g: 600 });
    }

    /** Texto que sube y se desvanece (gritos: ¡PITA!, ¡PARADA!…). */
    float(text, x, y, color) {
      let f = this.floats.get();
      if (!f) {
        // reemplazar el más viejo
        let old = null;
        this.floats.each((it) => { if (!old || it.age > old.age) old = it; });
        f = old;
      }
      if (!f) return;
      f.text = text;
      f.x = U.clamp(x, 120, L.W - 140);
      f.y = y;
      f.age = 0;
      f.life = 1.3;
      f.color = color || '#ffd23f';
    }

    clear() {
      this.parts.clear();
      this.floats.clear();
    }

    update(dt) {
      this.parts.each((p) => {
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          return;
        }
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.kind === 'confetti') p.vx *= 0.99;
      });
      this.floats.each((f) => {
        f.age += dt;
        if (f.age >= f.life) f.active = false;
      });
      if (this.rain > 0.01) {
        for (const d of this.drops) {
          d.y += d.v * dt;
          d.x -= d.v * 0.18 * dt;
          if (d.y > L.ROAD_Y + L.ROAD_H) {
            d.y = L.TOP.h - Math.random() * 200;
            d.x = Math.random() * (L.W + 200);
          }
        }
      }
    }

    drawRain(ctx) {
      if (this.rain <= 0.01) return;
      const n = Math.floor(this.drops.length * this.rain);
      ctx.strokeStyle = 'rgba(200,225,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const d = this.drops[i];
        if (d.y < L.TOP.h) continue;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.l * 0.18, d.y - d.l);
      }
      ctx.stroke();
    }

    draw(ctx) {
      this.parts.each((p) => {
        const k = 1 - p.age / p.life;
        switch (p.kind) {
          case 'confetti':
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = Math.min(1, k * 3);
            ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
            ctx.restore();
            break;
          case 'heart':
            ctx.globalAlpha = Math.min(1, k * 2);
            ctx.fillStyle = p.color;
            heart(ctx, p.x, p.y, p.size);
            break;
          case 'zzz':
            ctx.globalAlpha = Math.min(1, k * 2);
            U.outlineText(ctx, 'z', p.x, p.y, { font: U.font(32), fill: '#cfe3ff', stroke: '#1b2a4a', lw: 5, align: 'center' });
            break;
          case 'note':
            ctx.globalAlpha = Math.min(1, k * 2);
            note(ctx, p.x, p.y, p.size, p.color);
            break;
          case 'smoke':
            ctx.globalAlpha = 1;
            ctx.fillStyle = p.color + (0.45 * k).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, Math.PI * 2);
            ctx.fill();
            break;
          default:
            ctx.globalAlpha = k;
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
      });
      ctx.globalAlpha = 1;
      this.floats.each((f) => {
        const k = f.age / f.life;
        ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
        const s = k < 0.12 ? 0.6 + (k / 0.12) * 0.4 : 1;
        ctx.save();
        ctx.translate(f.x, f.y - k * 70);
        ctx.scale(s, s);
        U.outlineText(ctx, f.text, 0, 0, { font: U.font(36, 'bold', U.FONT_TITLE), fill: f.color, stroke: '#10121f', lw: 8, align: 'center', baseline: 'middle' });
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    }
  }

  GG.Effects = Effects;
  GG.drawHeart = heart;
})();
