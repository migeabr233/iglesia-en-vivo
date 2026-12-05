/* IGLESIA EN VIVO — panel del host (no sale en el stream).
 * Habla con el mismo servidor por WebSocket con role=panel.
 * El servidor ya manda panelState al conectar y lo actualiza cuando cambia.
 */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var token = params.get('token') || '';
  var extra = token ? '&token=' + encodeURIComponent(token) : '';

  var $ = function (id) { return document.getElementById(id); };
  var logEntries = [];
  var giftEntries = [];
  var simRunning = false;
  var paused = false;
  var soundOn = true;
  var sermonOn = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function notice(text, level) {
    var d = document.createElement('div');
    d.className = 'notice ' + (level || 'info');
    d.textContent = text;
    $('notices').appendChild(d);
    setTimeout(function () { d.remove(); }, 8000);
  }

  function send(cmd) { net.send(cmd); }

  function onMessage(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'snapshot':
        if (m.stats) renderStats(m.stats);
        paused = !!m.paused; soundOn = m.sound !== false; sermonOn = !!m.sermonPlaying;
        syncToggles();
        break;
      case 'stats': renderStats(m); break;
      case 'panelState': renderPanel(m); break;
      case 'status':
        $('st-tiktok').textContent = (m.tiktok && m.tiktok.state) || '—';
        $('st-sim').textContent = m.sim && m.sim.running ? 'ON' : 'OFF';
        simRunning = !!(m.sim && m.sim.running);
        $('btn-sim').textContent = 'Simulador: ' + (simRunning ? 'ON' : 'OFF');
        $('sim-warning').hidden = !(m.tiktok && m.tiktok.state === 'connected');
        break;
      case 'logInit':
        logEntries = (m.entries || []).slice(-30);
        renderLog();
        break;
      case 'log':
        logEntries.push(m.entry);
        if (logEntries.length > 30) logEntries.shift();
        renderLog();
        break;
      case 'giftLog':
        giftEntries.unshift(m.entry);
        if (giftEntries.length > 30) giftEntries.pop();
        renderGifts();
        break;
      case 'notice': notice(m.text, m.level); break;
      case 'sermon': sermonOn = !!m.playing; syncToggles(); break;
      case 'ack':
        if (!m.ok) notice('El servidor no aceptó el comando: ' + (m.cmd || ''), 'bad');
        break;
      default: break;
    }
  }

  function renderStats(s) {
    $('st-viewers').textContent = s.viewers != null ? s.viewers : '—';
    $('st-likes').textContent = s.likes != null ? s.likes : '—';
    $('st-pax').textContent = (s.pax != null ? s.pax : '—') + (s.cap ? '/' + s.cap : '');
    $('st-queue').textContent = s.queue != null ? s.queue : '—';
    $('st-mode').textContent = (s.modeLabel || s.mode || '—') + (s.modeRemaining != null ? ' (' + s.modeRemaining + 's)' : '');
    $('st-verse').textContent = s.verse ? s.verse.text + ' — ' + s.verse.ref : '—';
    if (s.sim != null) $('st-sim-count').textContent = s.sim + (s.simQueue ? ' (+' + s.simQueue + ' en puerta)' : '');
    if (s.real != null) $('st-real-count').textContent = s.real + (s.realQueue ? ' (+' + s.realQueue + ' en puerta)' : '');
    if (s.pax != null) $('st-total-count').textContent = s.pax + (s.cap ? '/' + s.cap : '');
    if (s.paused != null) { paused = !!s.paused; syncToggles(); }
    if (s.sound != null) { soundOn = !!s.sound; syncToggles(); }
    if (s.sermonPlaying != null) { sermonOn = !!s.sermonPlaying; syncToggles(); }
  }

  function syncToggles() {
    $('btn-pause').textContent = paused ? '▶ Reanudar' : '⏸ Pausar';
    $('btn-sound').textContent = soundOn ? '🔊 Sonido: ON' : '🔇 Sonido: OFF';
    $('btn-sermon').textContent = sermonOn ? '🎙️ Sermón (voz IA): ON' : '🎙️ Sermón (voz IA): OFF';
  }

  function seatLabel(x) {
    if (x.slot == null) return '—';
    if (x.vip) return '1ª fila 👑';
    return 'Fila ' + ((x.row || 0) + 1) + ' · Asiento ' + ((x.seat || 0) + 1);
  }

  function renderPanel(p) {
    var tb = $('pax-table').querySelector('tbody');
    tb.innerHTML = '';
    (p.people || []).forEach(function (x) {
      var tr = document.createElement('tr');
      if (x.sleeping) tr.className = 'sleeping';
      tr.innerHTML =
        '<td>' + esc(x.name) + (x.vip ? ' 👑' : '') + (x.frequent ? ' ★' : '') + (x.sleeping ? ' 💤' : '') + (x.simulated ? ' 🤖' : '') + '</td>' +
        '<td>@' + esc(x.user || '') + '</td>' +
        '<td>' + seatLabel(x) + '</td>' +
        '<td>' + (x.msgs || 0) + '</td>' +
        '<td>' + (x.minutes || 0) + '</td>' +
        '<td>' + (x.idleSec || 0) + 's</td>' +
        '<td>' + (x.vipLeft ? x.vipLeft + 's' : '—') + '</td>' +
        '<td class="actions">' +
        '<button data-act="vip" data-id="' + esc(x.id) + '">1ª fila</button>' +
        '<button data-act="kick" data-id="' + esc(x.id) + '">Sacar</button>' +
        '<button data-act="block" data-id="' + esc(x.id) + '" data-name="' + esc(x.name) + '" data-user="' + esc(x.user || '') + '">Bloquear</button>' +
        '</td>';
      tb.appendChild(tr);
    });
    $('pax-count').textContent = (p.people || []).length;
    var ql = $('queue-list');
    ql.innerHTML = '';
    (p.queue || []).forEach(function (q) {
      var li = document.createElement('li');
      li.textContent = q.name + ' (@' + (q.id || '') + ')';
      ql.appendChild(li);
    });
    $('queue-count').textContent = (p.queue || []).length;
    var rk = $('ranking');
    rk.innerHTML = '';
    (p.ranking || []).forEach(function (r) {
      var li = document.createElement('li');
      li.textContent = (r.name || r.id) + ' · ' + (r.n || 0) + ' mensajes';
      rk.appendChild(li);
    });
    var bl = $('blacklist');
    bl.innerHTML = '';
    (p.blacklist || []).forEach(function (b) {
      var li = document.createElement('li');
      li.textContent = (b.name || b.userId) + ' (@' + (b.username || '') + ') — ' + (b.at || '');
      var btn = document.createElement('button');
      btn.textContent = 'Desbloquear';
      btn.onclick = function () { send({ cmd: 'unblock', id: b.userId }); };
      li.appendChild(document.createTextNode(' '));
      li.appendChild(btn);
      bl.appendChild(li);
    });
    $('bl-count').textContent = (p.blacklist || []).length;
    if (p.mode) $('st-mode').textContent = p.mode.label + (p.mode.remaining != null ? ' (' + Math.ceil(p.mode.remaining) + 's)' : '');
    if (p.verse) $('st-verse').textContent = p.verse.text + ' — ' + p.verse.ref;
    if (p.stats) renderStats(p.stats);
  }

  function renderLog() {
    var ul = $('log');
    ul.innerHTML = '';
    logEntries.slice().reverse().forEach(function (e) {
      var li = document.createElement('li');
      if (e.filtered) li.className = 'filtered';
      var time = new Date(e.ts).toLocaleTimeString();
      li.textContent = '[' + time + '] ' + (e.name || e.user || '?') + ': ' + (e.shown || e.text || '') +
        (e.filtered ? '  [FILTRADO: ' + (e.reasons || []).join(', ') + ']' : '');
      ul.appendChild(li);
    });
  }

  function renderGifts() {
    var ul = $('gifts');
    ul.innerHTML = '';
    giftEntries.forEach(function (g) {
      var li = document.createElement('li');
      li.textContent = '[' + new Date(g.ts).toLocaleTimeString() + '] ' + g.name + ' mandó ' + g.gift +
        ' ×' + (g.rep || 1) + ' (' + (g.coins || 0) + ' monedas, ' + (g.tier || '') + ')';
      ul.appendChild(li);
    });
  }

  // ------------------------------------------------------------ controles
  var net = new window.GG.Net('panel', onMessage, function (ok) {
    var c = $('conn');
    c.textContent = ok ? 'Conectado' : 'Sin conexión';
    c.className = 'conn ' + (ok ? 'on' : 'off');
  });
  net.extraQuery = extra;
  net.connect();

  document.querySelectorAll('#modes button').forEach(function (b) {
    b.onclick = function () { send({ cmd: 'mode', mode: b.getAttribute('data-mode') }); };
  });
  $('btn-next-verse').onclick = function () { send({ cmd: 'nextVerse' }); };
  $('btn-sermon').onclick = function () { send({ cmd: 'sermon', on: !sermonOn }); };
  $('btn-pause').onclick = function () { send({ cmd: 'pause' }); };
  $('btn-sound').onclick = function () { send({ cmd: 'sound' }); };
  $('btn-clear').onclick = function () { send({ cmd: 'clearBubbles' }); };
  $('btn-ranking').onclick = function () { send({ cmd: 'ranking' }); };
  $('btn-reset').onclick = function () {
    if (confirm('¿Reiniciar el culto? Se van todos de la iglesia y se resetean los likes.')) send({ cmd: 'resetRound' });
  };
  $('btn-sim').onclick = function () { send({ cmd: 'sim', on: !simRunning }); };
  $('btn-sim-fill').onclick = function () {
    var t = parseInt($('sim-target').value, 10);
    if (!isFinite(t)) t = 50;
    t = Math.max(0, Math.min(168, t));
    send({ cmd: 'sim-fill', n: t });
  };
  $('btn-sim-add10').onclick = function () { send({ cmd: 'sim-add', n: 10 }); };
  $('btn-sim-add25').onclick = function () { send({ cmd: 'sim-add', n: 25 }); };
  $('btn-sim-full').onclick = function () { send({ cmd: 'sim-fill', n: 168 }); };
  $('btn-sim-remove-all').onclick = function () {
    if (confirm('¿Sacar a toda la gente simulada? La gente real se queda sentada.')) send({ cmd: 'sim-remove-all' });
  };
  $('btn-burst').onclick = function () { send({ cmd: 'burst' }); };
  $('btn-reload').onclick = function () { send({ cmd: 'reloadLists' }); };
  $('btn-tt-connect').onclick = function () {
    var u = $('tt-user').value.trim().replace(/^@/, '');
    if (!u) { notice('Escribe tu usuario de TikTok primero.', 'warn'); return; }
    send({ cmd: 'tiktokConnect', username: u });
  };
  $('btn-tt-disconnect').onclick = function () { send({ cmd: 'tiktokDisconnect' }); };
  $('btn-announce').onclick = function () {
    var v = $('announce-text').value.trim();
    if (!v) return;
    send({ cmd: 'announce', text: v });
    $('announce-text').value = '';
  };
  $('btn-test').onclick = function () {
    var v = $('test-text').value.trim();
    if (!v) return;
    send({ cmd: 'testComment', text: v });
    $('test-text').value = '';
  };
  $('pax-table').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    var id = b.getAttribute('data-id');
    if (act === 'kick') send({ cmd: 'kick', id: id });
    if (act === 'vip') send({ cmd: 'vip', id: id });
    if (act === 'block') {
      if (confirm('¿Bloquear a ' + b.getAttribute('data-name') + ' para este live y los próximos?')) {
        send({ cmd: 'block', id: id, name: b.getAttribute('data-name'), user: b.getAttribute('data-user') });
      }
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    var k = ev.key.toLowerCase();
    if (k === 'p') send({ cmd: 'mode', mode: 'predica' });
    else if (k === 'a') send({ cmd: 'mode', mode: 'alabanza' });
    else if (k === 'g') send({ cmd: 'mode', mode: 'gozo' });
    else if (k === 'l') send({ cmd: 'mode', mode: 'lectura' });
    else if (k === 'o') send({ cmd: 'mode', mode: 'oracion' });
    else if (k === 'v') send({ cmd: 'nextVerse' });
    else if (k === 's') send({ cmd: 'sermon', on: !sermonOn });
    else if (k === 'b') send({ cmd: 'clearBubbles' });
    else if (k === ' ') { ev.preventDefault(); send({ cmd: 'pause' }); }
  });
})();
