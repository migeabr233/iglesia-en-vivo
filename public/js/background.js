/* Interior de la iglesia evangélica: vitral con cruz, tarima con púlpito,
 * pastor, banda de alabanza y pantallas laterales con el versículo. */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});
  const U = GG.U;
  const L = GG.L;

  const GLASS_COLORS = ['#e63946', '#ffd23f', '#3a86ff', '#06d6a0', '#8338ec', '#ff8fab'];

  function drawStainedGlass(ctx, x, y, w, h, t) {
    ctx.save();
    // marco
    U.roundRect(ctx, x - 8, y - 8, w + 16, h + 16, 14);
    ctx.fillStyle = '#5a3413';
    ctx.fill();
    // vidrios
    const cols = 4, rows = 3;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const glow = 0.75 + 0.25 * Math.sin(t * 1.2 + (r * cols + c));
        ctx.fillStyle = U.alpha(GLASS_COLORS[(r * cols + c) % GLASS_COLORS.length], glow);
        ctx.fillRect(x + 4 + (c * w) / cols, y + 4 + (r * h) / rows, w / cols - 8, h / rows - 8);
      }
    }
    // cruz dorada en el centro
    ctx.fillStyle = '#ffd23f';
    const cx = x + w / 2, cy = y + h / 2;
    ctx.fillRect(cx - 6, cy - 34, 12, 68);
    ctx.fillRect(cx - 22, cy - 16, 44, 12);
    ctx.restore();
  }

  function drawStage(ctx, t, mode, verse, pastorText) {
    const S = L.STAGE;
    // pared de fondo
    ctx.fillStyle = '#f3e5c8';
    ctx.fillRect(S.x, S.y, S.w, S.h);
    // vitral
    drawStainedGlass(ctx, L.GLASS.x, L.GLASS.y, L.GLASS.w, L.GLASS.h, t);
    // letrero
    ctx.fillStyle = '#7a4a21';
    ctx.font = U.font(34, 'bold', U.FONT_TITLE);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('JESÚS ES EL SEÑOR', S.x + S.w / 2, S.y + S.h - 96);
    // pancartas
    ctx.font = U.font(32, 'bold');
    ctx.fillStyle = '#a31621';
    U.roundRect(ctx, S.x + 16, S.y + 190, 200, 54, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('CRISTO VIVE', S.x + 116, S.y + 218);
    ctx.fillStyle = '#1d70b8';
    U.roundRect(ctx, S.x + S.w - 216, S.y + 190, 200, 54, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('ALELUYA', S.x + S.w - 116, S.y + 218);

    // piso de la tarima
    ctx.fillStyle = '#8d6b3d';
    ctx.fillRect(S.x, S.y + S.h - 78, S.w, 78);
    ctx.fillStyle = '#a31621';
    ctx.fillRect(S.x, S.y + S.h - 78, S.w, 10);

    // pantallas laterales con el versículo
    drawScreen(ctx, S.x + 30, S.y + 300, 250, 64, verse);
    drawScreen(ctx, S.x + S.w - 280, S.y + 300, 250, 64, verse);

    // banda: tecladista (izquierda) y baterista (derecha)
    drawMusician(ctx, S.x + 150, S.y + S.h - 78, t, mode, 'teclado');
    drawMusician(ctx, S.x + S.w - 150, S.y + S.h - 78, t, mode, 'bateria');

    // púlpito + pastor en el centro
    drawPulpit(ctx, S.x + S.w / 2, S.y + S.h - 78, t, mode, pastorText);
  }

  function drawScreen(ctx, x, y, w, h, verse) {
    ctx.save();
    ctx.fillStyle = '#10121f';
    U.roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 3;
    U.roundRect(ctx, x, y, w, h, 8);
    ctx.stroke();
    if (verse) {
      ctx.fillStyle = '#ffffff';
      ctx.font = U.font(26);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = U.wrap(ctx, verse.text, w - 16, 2, 0);
      lines.forEach((ln, i) => ctx.fillText(ln, x + w / 2, y + h / 2 - (lines.length - 1) * 14 + i * 28));
    }
    ctx.restore();
  }

  function drawMusician(ctx, x, y, t, mode, kind) {
    const playing = mode === 'alabanza' || mode === 'gozo';
    const bounce = playing ? Math.abs(Math.sin(t * 5 + x)) * 6 : 0;
    ctx.save();
    ctx.translate(x, y - bounce);
    // cuerpo
    ctx.fillStyle = kind === 'teclado' ? '#2a9d8f' : '#e76f51';
    ctx.beginPath();
    ctx.arc(0, -58, 14, 0, Math.PI * 2);
    ctx.fill();
    U.roundRect(ctx, -16, -46, 32, 46, 8);
    ctx.fill();
    if (kind === 'teclado') {
      // teclado
      ctx.fillStyle = '#222';
      ctx.fillRect(-34, -6, 68, 14);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 7; i++) ctx.fillRect(-32 + i * 9, -4, 7, 10);
    } else {
      // batería: dos tambores
      ctx.fillStyle = '#f5f5f5';
      ctx.beginPath(); ctx.arc(-14, -4, 12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(14, -4, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8d6b3d';
      ctx.lineWidth = 3;
      const hit = playing ? Math.sin(t * 10) * 8 : 0;
      ctx.beginPath(); ctx.moveTo(-20, -30); ctx.lineTo(-14, -12 + hit); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(20, -30); ctx.lineTo(14, -12 - hit); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPulpit(ctx, x, y, t, mode, pastorText) {
    const gest = mode === 'predica' || mode === 'lectura'
      ? Math.sin(t * 2.4) * 6
      : mode === 'alabanza' || mode === 'gozo' ? Math.sin(t * 5) * 10 : 0;
    ctx.save();
    ctx.translate(x, y);
    // pastor (detrás del púlpito)
    ctx.fillStyle = '#1d2b53';
    U.roundRect(ctx, -26, -96, 52, 66, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-8, -96, 16, 20); // camisa
    ctx.fillStyle = '#e8b184';
    ctx.beginPath(); ctx.arc(0, -108, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#241a12';
    ctx.beginPath(); ctx.arc(0, -112, 16, Math.PI, 0); ctx.fill();
    // brazo gesticulando
    ctx.strokeStyle = '#e8b184';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(24, -80);
    ctx.lineTo(40, -108 + gest);
    ctx.stroke();
    // micrófono
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-30, -70); ctx.lineTo(-14, -96); ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(-13, -98, 6, 0, Math.PI * 2); ctx.fill();
    // púlpito de madera
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath();
    ctx.moveTo(-52, -34);
    ctx.lineTo(52, -34);
    ctx.lineTo(38, 0);
    ctx.lineTo(-38, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.font = U.font(30, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✝', 0, -16);
    // burbuja del pastor
    if (pastorText) {
      const w = Math.min(560, ctx.measureText(pastorText).width + 40);
      const bx = -w / 2, by = -196;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      U.roundRect(ctx, bx, by, w, 52, 14);
      ctx.fill();
      ctx.strokeStyle = '#7a4a21';
      ctx.lineWidth = 3;
      U.roundRect(ctx, bx, by, w, 52, 14);
      ctx.stroke();
      ctx.fillStyle = '#1d2b53';
      ctx.font = U.font(30);
      ctx.fillText(pastorText.length > 40 ? pastorText.slice(0, 40) + '…' : pastorText, 0, by + 27);
    }
    ctx.restore();
  }

  GG.drawStage = drawStage;
  GG.drawStainedGlass = drawStainedGlass;
})();
