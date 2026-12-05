/* IGLESIA EN VIVO — escena OBS 1080x1920 (canvas).
 * El servidor es la fuente de verdad: aquí solo se dibuja y se anima.
 * - 12 filas x 14 asientos (168), tipo cine, con pasillo central.
 * - La gente entra caminando por la puerta y el pasillo hasta su asiento.
 * - 5 modos: Prédica, Alabanza, Gozo, Lectura, Oración.
 * - 5 cámaras: ?cam=general | atras | frente | lateral | pulpito
 */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});
  const U = GG.U;
  const L = GG.L;

  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(location.search);
  const SIM = params.get('sim') === '1';
  const DEBUG = params.get('debug') === '1';
  const CAMS = ['general', 'atras', 'frente', 'lateral', 'pulpito'];
  let cam = CAMS.includes(params.get('cam')) ? params.get('cam') : 'general';

  let cfg = null;
  let audio = null;

  const people = new Map(); // id -> { p, x, y, s, entering, leaving, jumpT }
  const entering = new Map(); // id -> { t }
  const leaving = new Map(); // id -> { t, fromX, fromY }
  let bubbles = []; // { name, text, id, until, color }
  let queue = [];
  let queueTotal = 0;
  let toasts = [];
  let card = null;
  let likes = 0;
  let viewers = 0;
  let mode = null; // { kind, label, remaining, duration }
  let verse = null;
  let pastorText = '';
  let pastorTextUntil = 0;
  let paused = false;
  let sermonPlaying = false;
  let instructionIdx = 0;
  let instructionT = 0;
  let t = 0;
  let lastFrame = performance.now();
  let drumT = 0;
  let organOn = false;

  const fx = new GG.Effects();

  // ------------------------------------------------------------ geometría
  function seatPos(row, seat) {
    const y = L.ROWS_TOP + row * 62;
    const w = 640 + row * 30;
    const cx = L.W / 2;
    const aisle = 46;
    let x;
    if (seat < 7) {
      const leftX0 = cx - w / 2;
      const leftX1 = cx - aisle;
      x = leftX0 + ((seat + 0.5) / 7) * (leftX1 - leftX0);
    } else {
      const rightX0 = cx + aisle;
      const rightX1 = cx + w / 2;
      x = rightX0 + ((seat - 7 + 0.5) / 7) * (rightX1 - rightX0);
    }
    const s = 0.55 + row * 0.045;
    return { x, y, s };
  }

  function doorPos() { return { x: L.W / 2, y: 1900 }; }

  function addPerson(p) {
    const pos = seatPos(p.row, p.seat);
    people.set(p.id, { p, x: pos.x, y: pos.y, s: pos.s, jumpT: Math.random() * 10 });
    entering.set(p.id, { t: 0 });
  }

  function removePerson(id) {
    const it = people.get(id);
    if (!it) return;
    leaving.set(id, { t: 0, fromX: it.x, fromY: it.y });
    people.delete(id);
  }

  // ------------------------------------------------------------ globitos
  function addBubble(id, name, text) {
    if (!text) return;
    const now = performance.now() / 1000;
    const maxB = (cfg && cfg.people && cfg.people.maxBubbles) || 6;
    const secs = (cfg && cfg.people && cfg.people.bubbleSeconds) || 4.5;
    bubbles = bubbles.filter((b) => b.until > now);
    if (bubbles.length >= maxB) bubbles.shift();
    bubbles.push({ id, name, text, until: now + secs });
  }

  function addToast(text, kind) {
    toasts.push({ text, kind: kind || 'info', until: performance.now() / 1000 + 5 });
    if (toasts.length > 3) toasts.shift();
  }

  // ------------------------------------------------------------ mensajes
  function onMessage(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'snapshot': {
        cfg = m.config || cfg;
        if (cfg) {
          GG.applySafe(cfg.layout && cfg.layout.safe);
          if (audio) audio.cfg = Object.assign(audio.cfg || {}, cfg.audio || {});
        }
        people.clear(); entering.clear(); leaving.clear();
        (m.people || []).forEach((p) => addPerson(p));
        queue = m.queue || [];
        queueTotal = m.queueTotal || 0;
        mode = m.mode || null;
        verse = m.verse || null;
        if (m.stats) { likes = m.stats.likes || 0; viewers = m.stats.viewers || 0; }
        paused = !!m.paused;
        sermonPlaying = !!m.sermonPlaying;
        syncSermon();
        break;
      }
      case 'stats':
        likes = m.likes != null ? m.likes : likes;
        viewers = m.viewers != null ? m.viewers : viewers;
        if (m.mode) mode = { kind: m.mode, label: m.modeLabel, remaining: m.modeRemaining, duration: mode ? mode.duration : 0 };
        if (m.verse) verse = m.verse;
        paused = !!m.paused;
        break;
      case 'board': {
        addPerson(m.p);
        if (audio) audio.ding();
        break;
      }
      case 'alight': removePerson(m.id); break;
      case 'move': {
        const it = people.get(m.id);
        if (it) {
          const row = Math.floor(m.slot / 14);
          const seat = m.slot % 14;
          const pos = seatPos(row, seat);
          it.p.slot = m.slot; it.p.row = row; it.p.seat = seat;
          it.x = pos.x; it.y = pos.y; it.s = pos.s;
        }
        break;
      }
      case 'pupdate': {
        const it = people.get(m.p.id);
        if (it) it.p = m.p;
        break;
      }
      case 'queue': queue = m.queue || []; queueTotal = m.total || 0; break;
      case 'say': {
        if (m.kind === 'pastor') {
          pastorText = m.text;
          pastorTextUntil = performance.now() / 1000 + 8;
        } else {
          addBubble(m.id, m.name, m.text);
        }
        break;
      }
      case 'shout': {
        const it = people.get(m.id);
        if (it) fx.float(m.text, it.x, it.y - 90 * it.s, m.text.indexOf('Aleluya') >= 0 ? '#ffd23f' : '#7dd8ff');
        if (m.text.indexOf('Aleluya') >= 0 && audio) audio.organChord();
        break;
      }
      case 'toast': addToast(m.text, m.kind); break;
      case 'card': card = { title: m.title, lines: m.lines || [], until: performance.now() / 1000 + (m.seconds || 6) }; break;
      case 'mode':
        if (m.phase === 'start') {
          mode = { kind: m.kind, label: m.label, remaining: m.remaining, duration: m.duration };
          addToast('Modo: ' + m.label + ' 🙏', 'info');
        }
        break;
      case 'verse': verse = m.verse; break;
      case 'likes': {
        likes = m.total != null ? m.total : likes;
        (m.ids || []).forEach((id) => {
          const it = people.get(id);
          if (it) fx.hearts(it.x, it.y - 60 * it.s, 2);
        });
        fx.hearts(980, 1500, 3);
        break;
      }
      case 'goal': addToast('¡Meta de ' + m.likes + ' likes! ' + (m.label || ''), 'goal'); break;
      case 'fx':
        if (m.kind === 'confetti') fx.confetti(150);
        else if (m.kind === 'goldenRain') { fx.confetti(220); if (audio) audio.bell(); }
        else if (m.kind === 'applause' && audio) audio.applause(3);
        else if (m.kind === 'bell' && audio) audio.bell();
        else if (m.kind === 'notes') {
          const it = people.get(m.id);
          if (it) fx.note(it.x, it.y - 80 * it.s);
        } else if (m.kind === 'zzz') {
          const it = people.get(m.id);
          if (it) fx.zzz(it.x + 14, it.y - 60 * it.s);
        }
        break;
      case 'sermon':
        sermonPlaying = !!m.playing;
        syncSermon();
        break;
      case 'control':
        paused = !!m.paused;
        if (m.sermonPlaying != null) { sermonPlaying = !!m.sermonPlaying; syncSermon(); }
        break;
      case 'clearBubbles': bubbles = []; break;
      case 'reset':
        people.clear(); entering.clear(); leaving.clear();
        bubbles = []; queue = []; queueTotal = 0; likes = 0; card = null; toasts = [];
        break;
      default: break;
    }
  }

  function syncSermon() {
    if (!audio || !cfg || !cfg.sermon) return;
    if (sermonPlaying && cfg.sermon.enabled !== false) audio.sermon(cfg.sermon.file, true);
    else if (audio.sermonPlaying()) audio.sermon(cfg.sermon.file, false);
  }

  // ------------------------------------------------------------ dibujo
  function poseFor(p) {
    if (p.sleeping) return 'sit';
    switch (mode && mode.kind) {
      case 'alabanza': return 'worship';
      case 'gozo': return 'dance';
      case 'lectura': return 'read';
      case 'oracion': return 'pray';
      default: return 'sit';
    }
  }

  function drawTopBar() {
    const T = L.TOP;
    ctx.fillStyle = '#1d2b53';
    ctx.fillRect(0, 0, L.W, T.h);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(0, T.h - 8, L.W, 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = U.font(44, 'bold', U.FONT_TITLE);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛪ IGLESIA EN VIVO', 40, 52);
    ctx.font = U.font(34);
    ctx.textAlign = 'right';
    ctx.fillText('👥 ' + U.fmtNum(people.size) + '  ❤️ ' + U.fmtNum(likes), L.W - 40, 52);
    ctx.textAlign = 'left';
    ctx.font = U.font(32);
    ctx.fillStyle = '#ffd23f';
    const modeLabel = mode ? mode.label : 'Prédica';
    ctx.fillText('Modo: ' + modeLabel, 40, 108);
    if (mode && mode.duration) {
      const w = 420;
      const frac = U.clamp(mode.remaining / mode.duration, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      U.roundRect(ctx, 560, 94, w, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#06d6a0';
      U.roundRect(ctx, 560, 94, w * frac, 26, 13);
      ctx.fill();
    }
  }

  function drawBubbles() {
    const B = L.BUB;
    const now = performance.now() / 1000;
    bubbles = bubbles.filter((b) => b.until > now);
    const cols = 3;
    const cw = (B.w - (cols - 1) * B.gap) / cols;
    const ch = (B.h - B.gap) / 2;
    bubbles.forEach((b, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = B.x + col * (cw + B.gap);
      const y = B.y + row * (ch + B.gap);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      U.roundRect(ctx, x, y, cw, ch, 16);
      ctx.fill();
      ctx.strokeStyle = '#1d2b53';
      ctx.lineWidth = 3;
      U.roundRect(ctx, x, y, cw, ch, 16);
      ctx.stroke();
      GG.drawProfile(ctx, x + 34, y + 34, 24, { id: b.id, name: b.name });
      ctx.fillStyle = '#1d2b53';
      ctx.font = U.font(30, 'bold');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(U.ellipsize(ctx, b.name, cw - 80), x + 66, y + 30);
      ctx.fillStyle = '#333';
      ctx.font = U.font(30);
      const lines = U.wrap(ctx, b.text, cw - 24, 2, 0);
      lines.forEach((ln, li) => ctx.fillText(ln, x + 14, y + 66 + li * 34));
      ctx.restore();
    });
  }

  function drawRows() {
    // alfombra del pasillo central
    ctx.fillStyle = '#a31621';
    const aisleTop = L.ROWS_TOP - 20;
    ctx.fillRect(L.W / 2 - 46, aisleTop, 92, L.ROWS_BOTTOM - aisleTop + 40);
    // puerta trasera (abajo)
    ctx.fillStyle = '#5a3413';
    U.roundRect(ctx, L.W / 2 - 110, 1820, 220, 100, 16);
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.font = U.font(34, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PUERTA', L.W / 2, 1870);

    // asientos por fila (de atrás hacia adelante para que los de adelante tapen)
    const rows = [];
    people.forEach((it) => rows.push(it));
    rows.sort((a, b) => b.p.row - a.p.row);
    rows.forEach((it) => {
      if (entering.has(it.p.id)) return; // se dibuja caminando
      drawSeated(it, t);
    });
    // los que entran caminan por el pasillo
    entering.forEach((e, id) => {
      const it = people.get(id);
      if (!it) { entering.delete(id); return; }
      const pos = walkPos(it, e.t);
      const walking = e.t < 1;
      GG.drawPerson(ctx, pos.x, pos.y, it.s, it.p, {
        time: t, pose: walking ? 'stand' : poseFor(it.p),
        sleeping: it.p.sleeping, vip: it.p.vip, rose: it.p.rose, crown: it.p.crown,
        glasses: it.p.glasses, nod: mode && mode.kind === 'predica', bow: mode && mode.kind === 'oracion'
      });
      drawNameTag(it, pos.x, pos.y - 52 * it.s, it.s);
    });
    // los que salen caminan de vuelta
    leaving.forEach((lv, id) => {
      const p = { id, name: '', gender: 'hombre', color: '#888', slot: 0 };
      const pos = leavePos(lv);
      GG.drawPerson(ctx, pos.x, pos.y, 0.8, p, { time: t, pose: 'stand' });
    });
  }

  function drawSeated(it, now) {
    const p = it.p;
    const pose = poseFor(p);
    let jump = 0;
    if (pose === 'dance') jump = Math.abs(Math.sin(now * 6 + it.jumpT)) * 0.9;
    GG.drawPerson(ctx, it.x, it.y, it.s, p, {
      time: now, pose, jump,
      sleeping: p.sleeping, vip: p.vip, rose: p.rose, crown: p.crown,
      glasses: p.glasses, nod: mode && mode.kind === 'predica', bow: mode && mode.kind === 'oracion'
    });
    drawNameTag(it, it.x, it.y - 52 * it.s, it.s);
    if (p.sleeping && Math.random() < 0.02) fx.zzz(it.x + 16, it.y - 62 * it.s);
  }

  function drawNameTag(it, x, y, s) {
    const p = it.p;
    ctx.save();
    ctx.font = U.font(26 * s + 10, 'bold');
    const w = Math.max(70, ctx.measureText(p.name).width + 52);
    const h = 34;
    const bx = U.clamp(x - w / 2, 10, L.W - w - 10);
    ctx.fillStyle = 'rgba(16,18,31,0.85)';
    U.roundRect(ctx, bx, y - h, w, h, 12);
    ctx.fill();
    GG.drawProfile(ctx, bx + 18, y - h / 2, 13, p);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(U.ellipsize(ctx, p.name, w - 44), bx + 36, y - h / 2 + 1);
    ctx.restore();
  }

  function walkPos(it, prog) {
    const door = doorPos();
    const seat = { x: it.x, y: it.y };
    if (prog < 0.7) {
      const k = prog / 0.7;
      return { x: L.W / 2, y: door.y + (seat.y - door.y) * k };
    }
    const k = (prog - 0.7) / 0.3;
    return { x: L.W / 2 + (seat.x - L.W / 2) * k, y: seat.y };
  }

  function leavePos(lv) {
    const door = doorPos();
    const k = Math.min(1, lv.t);
    return { x: L.W / 2 + (lv.fromX - L.W / 2) * (1 - k), y: lv.fromY + (door.y - lv.fromY) * k };
  }

  function drawBottomBar() {
    const B = L.BOTTOM;
    ctx.fillStyle = '#1d2b53';
    ctx.fillRect(0, B.y, L.W, B.h);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(0, B.y, L.W, 8);
    const instructions = (cfg && cfg.ui && cfg.ui.instructions) || ['Comenta para entrar ⛪'];
    const text = instructions[instructionIdx % instructions.length];
    ctx.fillStyle = '#ffffff';
    ctx.font = U.font(38, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, L.W / 2, B.y + 70);
    ctx.font = U.font(32);
    ctx.fillStyle = '#ffd23f';
    const q = queueTotal > 0 ? `En la puerta: ${queueTotal} esperando` : 'La puerta está abierta 🙏';
    ctx.fillText(q, L.W / 2, B.y + 130);
    ctx.fillStyle = '#ffffff';
    ctx.font = U.font(30);
    ctx.fillText('Cámara: ' + cam + '  (1-5 para cambiar)', L.W / 2, B.y + 190);
  }

  function drawCard() {
    if (!card) return;
    const now = performance.now() / 1000;
    if (now > card.until) { card = null; return; }
    ctx.save();
    ctx.fillStyle = 'rgba(16,18,31,0.82)';
    ctx.fillRect(0, 0, L.W, L.H);
    const w = 880;
    const h = 220 + card.lines.length * 46;
    const x = (L.W - w) / 2;
    const y = 700;
    ctx.fillStyle = '#ffd23f';
    U.roundRect(ctx, x, y, w, h, 24);
    ctx.fill();
    ctx.fillStyle = '#1d2b53';
    ctx.font = U.font(46, 'bold', U.FONT_TITLE);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.title, L.W / 2, y + 70);
    ctx.font = U.font(34);
    card.lines.forEach((ln, i) => ctx.fillText(ln, L.W / 2, y + 140 + i * 46));
    ctx.restore();
  }

  function drawToasts() {
    const now = performance.now() / 1000;
    toasts = toasts.filter((x) => x.until > now);
    toasts.forEach((toast, i) => {
      const y = L.TOAST_Y + i * 62;
      ctx.save();
      ctx.font = U.font(34, 'bold');
      const w = Math.min(980, ctx.measureText(toast.text).width + 60);
      ctx.fillStyle = 'rgba(16,18,31,0.9)';
      U.roundRect(ctx, (L.W - w) / 2, y, w, 52, 16);
      ctx.fill();
      ctx.fillStyle = toast.kind === 'goal' || toast.kind === 'gift' ? '#ffd23f' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(toast.text, L.W / 2, y + 27);
      ctx.restore();
    });
  }

  function drawSafe() {
    if (!DEBUG) return;
    const s = L.safe;
    ctx.save();
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 4;
    ctx.strokeRect(s.left, s.top, L.W - s.left - s.right, L.H - s.top - s.bottom);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, L.W, L.H);
    // fondo: paredes claras
    ctx.fillStyle = '#f7ecd2';
    ctx.fillRect(0, 0, L.W, L.H);

    ctx.save();
    if (cam === 'atras') {
      ctx.translate(L.W / 2, 1500); ctx.scale(1.25, 1.25); ctx.translate(-L.W / 2, -1500);
    } else if (cam === 'frente') {
      ctx.translate(L.W / 2, 350); ctx.scale(1.35, 1.35); ctx.translate(-L.W / 2, -350);
    } else if (cam === 'lateral') {
      ctx.translate(-70, 0); ctx.scale(1.08, 1.08);
    } else if (cam === 'pulpito') {
      ctx.translate(L.W / 2, 1150); ctx.scale(1.55, 1.55); ctx.translate(-L.W / 2, -1150);
    }

    if (cam !== 'pulpito') {
      GG.drawStage(ctx, t, mode ? mode.kind : 'predica', verse, pastorTextUntil > performance.now() / 1000 ? pastorText : '');
    } else {
      // desde el púlpito: se ve la congregación de frente, sin tarima
      ctx.fillStyle = '#7a4a21';
      ctx.font = U.font(40, 'bold');
      ctx.textAlign = 'center';
      ctx.fillText('JESÚS ES EL SEÑOR', L.W / 2, 240);
    }
    drawBubbles();
    drawRows();
    fx.drawRain(ctx);
    fx.draw(ctx);
    ctx.restore();

    // modo Oración: luces bajas sobre la congregación
    if (mode && mode.kind === 'oracion') {
      ctx.fillStyle = 'rgba(10,10,40,0.35)';
      ctx.fillRect(0, L.ROWS_TOP - 30, L.W, L.ROWS_BOTTOM - L.ROWS_TOP + 60);
    }

    drawTopBar();
    drawBottomBar();
    drawToasts();
    drawCard();
    drawSafe();
    if (paused) {
      ctx.fillStyle = 'rgba(16,18,31,0.6)';
      ctx.fillRect(0, 0, L.W, L.H);
      ctx.fillStyle = '#ffffff';
      ctx.font = U.font(60, 'bold');
      ctx.textAlign = 'center';
      ctx.fillText('⏸ PAUSA', L.W / 2, L.H / 2);
    }
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    t += dt;
    instructionT += dt;
    if (instructionT > 8) {
      instructionT = 0;
      instructionIdx++;
    }
    // avance de entradas/salidas
    entering.forEach((e, id) => {
      e.t += dt / 2.2;
      if (e.t >= 1) entering.delete(id);
    });
    leaving.forEach((lv, id) => {
      lv.t += dt / 1.5;
      if (lv.t >= 1) leaving.delete(id);
    });
    // música según el modo
    const musical = mode && (mode.kind === 'alabanza' || mode.kind === 'gozo');
    if (audio) {
      if (musical && !organOn) { audio.startOrgan(); organOn = true; }
      if (!musical && organOn) { audio.stopOrgan(); organOn = false; }
      if (musical) {
        drumT -= dt;
        if (drumT <= 0) { drumT = mode.kind === 'gozo' ? 0.45 : 0.9; audio.drum(); }
        if (Math.random() < dt * 2) {
          const arr = Array.from(people.values());
          if (arr.length) {
            const it = arr[Math.floor(Math.random() * arr.length)];
            fx.note(it.x, it.y - 80 * it.s);
          }
        }
      }
    }
    fx.update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ arranque
  audio = new GG.AudioEngine((cfg && cfg.audio) || {});
  const net = new GG.Net('game', onMessage, function () {});
  net.onOpenHook = function () {
    net.send({ cmd: 'hello', sim: SIM });
  };
  net.connect();

  document.addEventListener('click', function () {
    if (audio) audio.unlock();
    const hint = document.getElementById('hint');
    if (hint) hint.style.display = 'none';
  });
  document.addEventListener('keydown', function (ev) {
    const n = parseInt(ev.key, 10);
    if (n >= 1 && n <= 5) cam = CAMS[n - 1];
  });

  requestAnimationFrame(frame);
})();
