/* Muñequitos de la iglesia: hombres de azul/negro/blanco, mujeres de
 * morado/rosado con vestido largo y pelo largo. Cada persona se ve igual
 * siempre (el color sale de su userId en el servidor). */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});
  const U = GG.U;

  const SKIN = ['#f2c89b', '#e8b184', '#d9a06b', '#c98d5f', '#f6d7b0'];

  function skinOf(id) {
    const h = U.hash(String(id || 'x'));
    return SKIN[h % SKIN.length];
  }

  /**
   * Dibuja una persona sentada/de pie en (x, y) — y es la base (los pies).
   * s = escala (alto aprox. 1.0 = 100 px). opts: { gender, color, pose,
   * sleeping, vip, rose, crown, glasses, cap, bible, jump, nod, bow }
   * pose: 'sit' | 'stand' | 'worship' (brazos al frente/arriba) | 'dance' | 'read' | 'pray'
   */
  function drawPerson(ctx, x, y, s, p, opts) {
    const o = opts || {};
    const t = o.time || 0;
    const pose = o.pose || 'sit';
    const skin = skinOf(p.id);
    const color = p.color || '#1d70b8';
    const isWoman = p.gender === 'mujer';
    const jump = o.jump || 0;
    const bob = pose === 'sit' && !o.sleeping ? Math.sin(t * 2 + (p.slot || 0)) * 1.5 * s : 0;
    const yy = y - jump * 26 * s + bob * 0.4;

    ctx.save();
    ctx.translate(x, yy);

    // --- cuerpo ---
    ctx.fillStyle = color;
    if (isWoman) {
      // vestido largo
      ctx.beginPath();
      ctx.moveTo(-13 * s, 2 * s);
      ctx.quadraticCurveTo(-16 * s, 26 * s, -19 * s, 40 * s);
      ctx.lineTo(19 * s, 40 * s);
      ctx.quadraticCurveTo(16 * s, 26 * s, 13 * s, 2 * s);
      ctx.closePath();
      ctx.fill();
    } else {
      // camisa + pantalón
      ctx.beginPath();
      ctx.moveTo(-12 * s, 2 * s);
      ctx.lineTo(12 * s, 2 * s);
      ctx.lineTo(13 * s, 22 * s);
      ctx.lineTo(-13 * s, 22 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2b2b3a';
      ctx.fillRect(-12 * s, 22 * s, 24 * s, 18 * s);
    }

    // --- brazos según el modo ---
    ctx.strokeStyle = skin;
    ctx.lineWidth = 5 * s;
    ctx.lineCap = 'round';
    const armUp = pose === 'worship' || pose === 'dance';
    const armFwd = pose === 'worship';
    const read = pose === 'read';
    const pray = pose === 'pray';
    const wave = armUp ? Math.sin(t * 6 + (p.slot || 0) * 1.3) * 4 * s : 0;
    ctx.beginPath();
    if (read) {
      // manos juntas con la Biblia
      ctx.moveTo(-11 * s, 8 * s);
      ctx.lineTo(-3 * s, 16 * s);
      ctx.moveTo(11 * s, 8 * s);
      ctx.lineTo(3 * s, 16 * s);
    } else if (pray) {
      ctx.moveTo(-11 * s, 8 * s);
      ctx.lineTo(-2 * s, 12 * s);
      ctx.moveTo(11 * s, 8 * s);
      ctx.lineTo(2 * s, 12 * s);
    } else if (armUp) {
      ctx.moveTo(-11 * s, 6 * s);
      ctx.lineTo(-16 * s, -16 * s + wave);
      ctx.moveTo(11 * s, 6 * s);
      ctx.lineTo(16 * s, -16 * s - wave);
    } else if (armFwd) {
      ctx.moveTo(-11 * s, 6 * s);
      ctx.lineTo(-6 * s, -8 * s);
      ctx.moveTo(11 * s, 6 * s);
      ctx.lineTo(6 * s, -8 * s);
    } else {
      // sentado, brazos abajo
      ctx.moveTo(-11 * s, 6 * s);
      ctx.lineTo(-13 * s, 20 * s);
      ctx.moveTo(11 * s, 6 * s);
      ctx.lineTo(13 * s, 20 * s);
    }
    ctx.stroke();

    // --- Biblia pequeñita en las manos (modo Lectura) ---
    if (read) {
      ctx.fillStyle = '#5a3413';
      ctx.fillRect(-7 * s, 12 * s, 14 * s, 9 * s);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(-1 * s, 12 * s, 2 * s, 9 * s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-6 * s, 13 * s, 5 * s, 7 * s);
      ctx.fillRect(1 * s, 13 * s, 5 * s, 7 * s);
    }

    // --- cabeza ---
    const headY = o.bow ? 2 * s : (o.nod ? Math.sin(t * 2.2 + (p.slot || 0)) * 1.2 * s : 0);
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -12 * s + headY, 11 * s, 0, Math.PI * 2);
    ctx.fill();

    // pelo
    if (isWoman) {
      ctx.fillStyle = '#3a2417';
      ctx.beginPath();
      ctx.arc(0, -14 * s + headY, 11.5 * s, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-11.5 * s, -14 * s + headY, 5 * s, 22 * s);
      ctx.fillRect(6.5 * s, -14 * s + headY, 5 * s, 22 * s);
    } else {
      ctx.fillStyle = '#241a12';
      ctx.beginPath();
      ctx.arc(0, -15 * s + headY, 11 * s, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();
    }

    // ojos (cerrados si duerme o si ora)
    ctx.fillStyle = '#222';
    if (o.sleeping || pray) {
      ctx.fillRect(-7 * s, -13 * s + headY, 4 * s, 1.6 * s);
      ctx.fillRect(3 * s, -13 * s + headY, 4 * s, 1.6 * s);
    } else {
      ctx.beginPath(); ctx.arc(-4.5 * s, -13 * s + headY, 1.6 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.5 * s, -13 * s + headY, 1.6 * s, 0, Math.PI * 2); ctx.fill();
    }

    // corona de honra / rosa
    if (o.crown) {
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(-9 * s, -21 * s + headY);
      ctx.lineTo(-5 * s, -28 * s + headY);
      ctx.lineTo(-1 * s, -21 * s + headY);
      ctx.lineTo(3 * s, -28 * s + headY);
      ctx.lineTo(9 * s, -21 * s + headY);
      ctx.lineTo(9 * s, -18 * s + headY);
      ctx.lineTo(-9 * s, -18 * s + headY);
      ctx.closePath();
      ctx.fill();
    }
    if (o.rose) {
      ctx.fillStyle = '#e75480';
      ctx.beginPath(); ctx.arc(12 * s, 4 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2e7d32';
      ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.moveTo(12 * s, 8 * s); ctx.lineTo(12 * s, 16 * s); ctx.stroke();
    }
    if (o.glasses) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.6 * s;
      ctx.strokeRect(-8 * s, -16 * s + headY, 7 * s, 5 * s);
      ctx.strokeRect(1 * s, -16 * s + headY, 7 * s, 5 * s);
    }
    ctx.restore();
  }

  /** Círculo de foto de perfil estilo TikTok con la inicial del nombre. */
  function drawProfile(ctx, x, y, r, p) {
    const h = U.hash(String(p.id || 'x'));
    const hues = [210, 280, 340, 25, 160, 45];
    const hue = hues[h % hues.length];
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${hue}, 65%, 55%)`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = U.font(r * 1.1, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initial = (p.name || '?').trim().charAt(0).toUpperCase() || '?';
    ctx.fillText(initial, x, y + r * 0.06);
    ctx.restore();
  }

  GG.drawPerson = drawPerson;
  GG.drawProfile = drawProfile;
})();
