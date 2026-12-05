'use strict';
/**
 * IGLESIA EN VIVO — servidor
 * Express (archivos de la escena y del panel) + ws (WebSocket en tiempo real).
 *
 * Flujo: TikTok LIVE / simulador / entrada genérica -> normalizador -> moderación
 *        -> lógica del culto (game.js) -> WebSocket -> escena (index.html) y panel (panel.html)
 */
const http = require('http');
const path = require('path');

let express;
let WebSocketServer;
try {
  express = require('express');
  ({ WebSocketServer } = require('ws'));
} catch (e) {
  console.error('\nFaltan dependencias. Ejecuta primero:  npm install\n');
  process.exit(1);
}

const { loadConfig, loadData, clientConfig, DATA_DIR, PUBLIC_DIR } = require('./config');
const { Moderation } = require('./moderation');
const { StateStore } = require('./state');
const { Game } = require('./game');
const { TikTokSource } = require('./sources/tiktok');
const { Simulator } = require('./sources/simulator');
const { handleIngestMessage } = require('./sources/generic');
const { makeLogger } = require('./util');

const log = makeLogger('iglesia');

let cfg;
try {
  cfg = loadConfig();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const data = loadData();
if (!data.versiculos.length) log.warn('data/versiculos.json está vacío o dañado; las pantallas no tendrán versículos.');
if (!Object.keys(data.frases).length) log.warn('data/frases-pastor.json está vacío o dañado; el pastor va a estar calladito.');
if (!data.badwords.length) log.warn('data/badwords.txt está vacío: el filtro de groserías no tiene palabras.');

const moderation = new Moderation(cfg, data.badwords);
const store = new StateStore(DATA_DIR, makeLogger('estado'));
const game = new Game({ config: cfg, frases: data.frases, versiculos: data.versiculos, moderation, store, log: makeLogger('culto') });
const CLIENT_CFG = clientConfig(cfg);

const args = process.argv.slice(2);
const SIM_FLAG = args.includes('--sim') || process.env.SIM === '1';

// ------------------------------------------------------------------ HTTP
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.get('/panel', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'panel.html')));
app.get('/api/health', (req, res) => res.json({ ok: true, status: statusObj() }));
app.use(express.static(PUBLIC_DIR, { index: 'index.html', etag: false, lastModified: false }));
app.use((req, res) => res.status(404).type('text/plain').send('No encontrado'));

const server = http.createServer(app);
const wssMain = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
const wssIngest = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // herramientas locales (no navegador)
  try {
    const h = new URL(o).hostname;
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h === host;
  } catch (e) {
    return false;
  }
}

server.on('upgrade', (req, socket, head) => {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (e) { socket.destroy(); return; }
  if (!originOk(req)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  if (u.pathname === '/ws') {
    wssMain.handleUpgrade(req, socket, head, (ws) => onMainConnection(ws, u));
  } else if (cfg.genericInput.enabled && u.pathname === cfg.genericInput.path) {
    if (cfg.genericInput.token && u.searchParams.get('token') !== cfg.genericInput.token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wssIngest.handleUpgrade(req, socket, head, (ws) => onIngestConnection(ws));
  } else {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  }
});

// ------------------------------------------------------------------ clientes
const clients = new Set();
let ingestCount = 0;

function send(c, msg) {
  if (c.ws.readyState !== 1) return;
  if (c.ws.bufferedAmount > 4 * 1024 * 1024) return; // cliente muy lento: descartamos
  c.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
}

function broadcast(msg, role) {
  const s = JSON.stringify(msg);
  for (const c of clients) if (!role || c.role === role) send(c, s);
}

function broadcastSnapshot() {
  const s = JSON.stringify(game.snapshot(CLIENT_CFG));
  for (const c of clients) send(c, s);
}

function panelNotice(text, level) {
  broadcast({ type: 'notice', text, level: level || 'info' }, 'panel');
}

function onMainConnection(ws, u) {
  const role = u.searchParams.get('role') === 'panel' ? 'panel' : 'game';
  if (role === 'panel' && cfg.server.panelToken && u.searchParams.get('token') !== cfg.server.panelToken) {
    ws.close(4001, 'token');
    return;
  }
  const c = { ws, role, alive: true };
  clients.add(c);
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', (buf) => onClientMessage(c, buf));
  ws.on('close', () => {
    clients.delete(c);
    sendStatus();
  });
  ws.on('error', () => {});
  send(c, game.snapshot(CLIENT_CFG));
  if (role === 'panel') {
    send(c, game.panelState());
    send(c, { type: 'logInit', entries: game.log30 });
  }
  sendStatus();
}

function onIngestConnection(ws) {
  ingestCount++;
  sendStatus();
  ws.on('message', (buf) => {
    const r = handleIngestMessage(buf.toString(), (ev) => game.ingest(ev));
    if (!r.ok) ws.send(JSON.stringify(r));
  });
  ws.on('close', () => {
    ingestCount = Math.max(0, ingestCount - 1);
    sendStatus();
  });
  ws.on('error', () => {});
}

// ------------------------------------------------------------------ fuentes
const tiktok = new TikTokSource(cfg.tiktok, cfg.gifts, makeLogger('tiktok'));
const sim = new Simulator(cfg.simulator, () => game.simContext());

tiktok.on('event', (ev) => game.ingest(ev));
tiktok.on('status', (st) => {
  if (st.state === 'connected' && sim.running && !cfg.simulator.allowWhileTikTokConnected) {
    sim.stop();
    panelNotice('Apagué el simulador porque ya estás conectado a TikTok en vivo.', 'warn');
  }
  if (st.state === 'reconnecting' || st.state === 'error') panelNotice('TikTok: ' + (st.error || st.state), 'bad');
  if (st.state === 'connected') panelNotice('¡Conectado a TikTok LIVE!', 'good');
  sendStatus();
});
sim.on('event', (ev) => game.ingest(ev));
sim.on('status', () => sendStatus());

function simAllowed() {
  return !tiktok.connected || cfg.simulator.allowWhileTikTokConnected;
}

function requestSim(on, from) {
  if (on && !simAllowed()) {
    panelNotice('El simulador está bloqueado mientras estás conectado a TikTok (para no mezclar eventos falsos en tu live).', 'warn');
    log.warn(`Ignoré pedido de simulador (${from}): TikTok está conectado.`);
    return;
  }
  if (on) sim.start();
  else sim.stop();
}

function statusObj() {
  let games = 0;
  let panels = 0;
  for (const c of clients) (c.role === 'panel' ? panels++ : games++);
  return {
    tiktok: tiktok.status(),
    sim: { running: sim.running },
    clients: { game: games, panel: panels, ingest: ingestCount },
    uptime: Math.round(process.uptime())
  };
}

function sendStatus() {
  broadcast(Object.assign({ type: 'status' }, statusObj()), 'panel');
}

function reloadLists() {
  const d = loadData();
  moderation.reload(d.badwords);
  if (Object.keys(d.frases).length) game.frases = d.frases;
  if (d.versiculos.length) game.versiculos = d.versiculos;
  panelNotice(`Listas recargadas: ${d.badwords.length} palabras prohibidas, ${d.versiculos.length} versículos.`, 'good');
}

function onClientMessage(c, buf) {
  let m;
  try { m = JSON.parse(buf.toString()); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.cmd === 'hello') {
    if (m.sim) requestSim(true, 'URL ?sim=1');
    return;
  }
  if (m.cmd === 'ping') {
    send(c, { type: 'pong', t: m.t });
    return;
  }
  if (c.role !== 'panel') return;
  switch (m.cmd) {
    case 'sim':
      requestSim(m.on == null ? !sim.running : !!m.on, 'panel');
      break;
    case 'burst':
      if (simAllowed()) {
        sim.startBurst(50, 3);
        panelNotice('Ráfaga de prueba: 50 comentarios por segundo durante 3 s.', 'info');
      } else panelNotice('La ráfaga de prueba usa el simulador; desconéctate de TikTok primero.', 'warn');
      break;
    case 'tiktokConnect':
      tiktok.start(m.username || cfg.tiktok.username);
      break;
    case 'tiktokDisconnect':
      tiktok.stop();
      break;
    case 'reloadLists':
      reloadLists();
      break;
    case 'testComment':
      game.ingest({
        type: 'comment', userId: 'host_prueba', username: 'host_prueba', nickname: 'Prueba del host',
        text: String(m.text || '').slice(0, 300), timestamp: Date.now(), source: 'panel'
      });
      break;
    case 'sim-add':
    case 'sim-fill':
    case 'sim-remove':
    case 'sim-remove-all': {
      // El host los controla a mano aunque esté en vivo: solo se avisa, no se bloquea.
      // (El que sí se bloquea con TikTok conectado es el simulador automático de arriba.)
      if (tiktok.connected) {
        panelNotice('Ojo: estás conectado a TikTok en vivo — la gente simulada se mezcla con la gente real en la pantalla.', 'warn');
      }
      send(c, { type: 'ack', cmd: m.cmd, ok: !!game.command(m) });
      break;
    }
    default: {
      const ok = game.command(m);
      send(c, { type: 'ack', cmd: m.cmd, ok: !!ok });
    }
  }
  sendStatus();
}

// ------------------------------------------------------------------ juego
game.on('msg', (m) => broadcast(m));
game.on('panel', (m) => broadcast(m, 'panel'));
game.on('reset', () => {
  broadcast({ type: 'reset' });
  broadcastSnapshot();
});

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.5, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    game.tick(dt);
  } catch (e) {
    log.error('Error en el ciclo del juego:', e);
  }
}, 100);

// Latido: cierra conexiones muertas
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) {
      try { c.ws.terminate(); } catch (e) { /* nada */ }
      clients.delete(c);
      continue;
    }
    c.alive = false;
    try { c.ws.ping(); } catch (e) { /* nada */ }
  }
}, 20000);

// ------------------------------------------------------------------ arranque
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    log.error(`El puerto ${cfg.server.port} ya está en uso. ¿Ya tienes el juego abierto en otra terminal? ` +
      'Ciérralo o cambia "server.port" en config.json.');
  } else log.error('Servidor:', e.message);
  process.exit(1);
});

server.listen(cfg.server.port, cfg.server.host, () => {
  const host = cfg.server.host === '0.0.0.0' ? 'localhost' : cfg.server.host;
  const base = `http://${host === '127.0.0.1' ? 'localhost' : host}:${cfg.server.port}`;
  const tok = cfg.server.panelToken ? '?token=' + cfg.server.panelToken : '';
  console.log('\n  ⛪  IGLESIA EN VIVO está abierta');
  console.log(`  Escena (OBS, 1080x1920):  ${base}`);
  console.log(`  Escena con simulador:     ${base}/?sim=1`);
  console.log(`  Panel del host:           ${base}/panel${tok}`);
  if (cfg.genericInput.enabled) console.log(`  Entrada genérica (WS):    ws://${host}:${cfg.server.port}${cfg.genericInput.path}`);
  console.log(`  Personas en la iglesia:  ${game.people.size}/168${game.restored ? '  (se recuperó la sesión anterior)' : ''}`);
  console.log(`  Likes acumulados:         ${game.likes.session}`);
  console.log('  Para salir: Ctrl+C\n');

  if (SIM_FLAG || cfg.simulator.enabledOnStart) {
    sim.start();
    log.info('Simulador ENCENDIDO (eventos falsos).');
  }
  if (!SIM_FLAG && cfg.tiktok.autoConnect) {
    if (cfg.tiktok.username) {
      log.info(`Conectando con el LIVE de @${cfg.tiktok.username}…`);
      tiktok.start(cfg.tiktok.username);
    } else {
      log.info('No hay usuario de TikTok en config.json (tiktok.username). Puedes escribirlo en el panel.');
    }
  }
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  log.info('Guardando estado y cerrando…');
  try { game.save(); } catch (e) { log.error('No pude guardar:', e.message); }
  try { tiktok.stop(); } catch (e) { /* nada */ }
  try { sim.stop(); } catch (e) { /* nada */ }
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// En pleno live es mejor anotar el error y seguir que apagarse.
process.on('uncaughtException', (e) => log.error('Error inesperado (el juego sigue):', e && e.stack ? e.stack : e));
process.on('unhandledRejection', (e) => log.error('Promesa rechazada (el juego sigue):', e && e.message ? e.message : e));
