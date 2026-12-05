'use strict';
/* Prueba de IGLESIA EN VIVO: sintaxis de todos los archivos JS,
 * carga de configuración y datos, moderación, arranque del servidor
 * y simulador por WebSocket (entra gente y cambia el modo).
 * Uso: npm test (después de npm install)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? '  OK  ' : '  FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  if (!ok) failures++;
}

// 1. Sintaxis de todos los JS del proyecto (sin node_modules)
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
    else if (p.endsWith('.js')) files.push(p);
  }
})(ROOT);
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    check('sintaxis ' + path.relative(ROOT, f), true);
  } catch (e) {
    check('sintaxis ' + path.relative(ROOT, f), false, String(e.stderr || e.message).split('\n')[0]);
  }
}

// 2. Archivos clave existen
for (const f of [
  'public/index.html', 'public/panel.html', 'public/js/scene.js', 'public/js/panel.js',
  'public/js/avatar.js', 'public/js/background.js', 'public/js/audio.js',
  'public/css/scene.css', 'public/css/panel.css', 'README.md',
  'public/audio/sermon-pastor-prueba.mp3',
  'data/versiculos.json', 'data/frases-pastor.json', 'data/badwords.txt'
]) {
  check('existe ' + f, fs.existsSync(path.join(ROOT, f)));
}

// 3. Configuración y datos
const { loadConfig, loadData } = require('../server/config');
let cfg;
try {
  cfg = loadConfig();
  check('config.json carga', true, 'puerto ' + cfg.server.port);
  // Sin variable PORT en el entorno, el puerto es el de config.json (8091).
  // Con PORT (como en Render), loadConfig la respeta: el test lo acepta.
  check('puerto es 8091 (o el de $PORT)', cfg.server.port === (Number(process.env.PORT) || 8091), String(cfg.server.port));
  check('capacidad 168 asientos', cfg.church.rows * cfg.church.seatsPerRow === 168,
    cfg.church.rows + 'x' + cfg.church.seatsPerRow);
  check('5 modos', Array.isArray(cfg.modes.order) && cfg.modes.order.length === 5,
    (cfg.modes.order || []).join(','));
  check('rotación automática apagada (manual)', cfg.modes.autoRotate === false, String(cfg.modes.autoRotate));
  check('simulator.defaultFill es 50', cfg.simulator.defaultFill === 50, String(cfg.simulator.defaultFill));} catch (e) {
  check('config.json carga', false, e.message);
}
const data = loadData();
check('versículos (' + data.versiculos.length + ')', data.versiculos.length >= 8, data.versiculos.length + ' versículos');
check('Salmo 23:1 incluido', data.versiculos.some((v) => v.ref === 'Salmo 23:1'));
check('frases del pastor cargan', Object.keys(data.frases).length >= 8, Object.keys(data.frases).length + ' grupos');
check('badwords cargan', data.badwords.length > 0, data.badwords.length + ' palabras');

// 4. Moderación
const { Moderation } = require('../server/moderation');
try {
  const mod = new Moderation(cfg, data.badwords);
  const clean = mod.checkMessage('amén hermanos 🙏🙏🙏🙏');
  check('moderación no revienta con emojis', !!clean && typeof clean.clean === 'string');
  const bad = mod.checkMessage('mira https://ejemplo.com entra ya');
  check('moderación bloquea links', bad.blocked === true, 'blocked=' + bad.blocked);
  const cmds = mod.detectCommands('amén');
  check('detecta amén', cmds.list.includes('amen'), JSON.stringify(cmds.list));
  const cmds2 = mod.detectCommands('me voy');
  check('detecta me voy', cmds2.list.includes('meVoy'), JSON.stringify(cmds2.list));
  const host = mod.cleanHostText('  ANUNCIO   del   pastor  ', 140);
  check('cleanHostText', host === 'ANUNCIO del pastor', JSON.stringify(host));
} catch (e) {
  check('moderación', false, e.message);
}

// 5. Servidor en vivo + simulador por WebSocket
const PORT = cfg.server.port;
const BASE = 'http://127.0.0.1:' + PORT;

function get(pathname) {
  return new Promise((resolve, reject) => {
    http.get(BASE + pathname, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

function getText(pathname) {
  return new Promise((resolve, reject) => {
    http.get(BASE + pathname, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const child = spawn(process.execPath, ['server/index.js', '--sim'], { cwd: ROOT, stdio: 'pipe' });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const kill = () => { try { child.kill('SIGTERM'); } catch (e) { /* nada */ } };

  try {
    // Esperar a que el servidor escuche (máx. 10 s)
    let up = false;
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      try { if (await get('/api/health') === 200) { up = true; break; } } catch (e) { /* reintento */ }
    }
    check('servidor arranca sin errores', up, up ? '' : out.slice(-500));
    if (up) {
      check('escena sirve 200', (await get('/')) === 200);
      check('panel sirve 200', (await get('/panel')) === 200);
      check('sermón MP3 sirve 200', (await get('/audio/sermon-pastor-prueba.mp3')) === 200);

      // WebSocket: el simulador debe meter gente y el panel debe cambiar el modo.
      const WebSocket = require('ws');
      const seen = { board: 0, mode: [], say: 0, likes: 0 };
      const gameWs = new WebSocket('ws://127.0.0.1:' + PORT + '/ws?role=game');
      const panelWs = new WebSocket('ws://127.0.0.1:' + PORT + '/ws?role=panel');
      const done = new Promise((resolve) => {
        let opened = 0;
        const onOpen = () => {
          opened++;
          if (opened === 2) {
            gameWs.send(JSON.stringify({ cmd: 'hello', sim: true }));
            setTimeout(() => panelWs.send(JSON.stringify({ cmd: 'mode', mode: 'alabanza' })), 1000);
            setTimeout(resolve, 16000);
          }
        };
        gameWs.on('open', onOpen);
        panelWs.on('open', onOpen);
        gameWs.on('message', (buf) => {
          let m;
          try { m = JSON.parse(buf.toString()); } catch (e) { return; }
          if (m.type === 'board') seen.board++;
          if (m.type === 'mode' && m.phase === 'start') seen.mode.push(m.kind);
          if (m.type === 'say') seen.say++;
          if (m.type === 'likes') seen.likes++;
          if (m.type === 'snapshot') seen.board += (m.people || []).length;
        });
        gameWs.on('error', () => {});
        panelWs.on('error', () => {});
      });
      await done;
      gameWs.close();
      panelWs.close();
      check('simulador mete gente a la iglesia', seen.board > 0, seen.board + ' entradas');
      check('simulador genera comentarios', seen.say > 0, seen.say + ' globitos');
      check('panel cambia el modo a Alabanza', seen.mode.includes('alabanza'), seen.mode.join(',') || 'sin cambios de modo');
      check('llegan likes', seen.likes > 0, seen.likes + ' actualizaciones');
      // Persistencia: el estado debe haberse guardado en data/state.json
      await sleep(600);
      const stateFile = path.join(ROOT, 'data', 'state.json');
      let saved = null;
      try { saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (e) { /* nada */ }
      check('estado persiste en data/state.json', !!(saved && saved.session && saved.session.people.length > 0),
        saved ? saved.session.people.length + ' personas guardadas' : 'sin archivo');
    }

    // Fase 2: control manual de la gente simulada, con el simulador automático APAGADO.
    kill();
    await sleep(800);
    for (const f of ['state.json', 'blacklist.json']) {
      try { fs.unlinkSync(path.join(ROOT, 'data', f)); } catch (e) { /* nada */ }
    }
    const child2 = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'pipe' });
    let out2 = '';
    child2.stdout.on('data', (d) => { out2 += d; });
    child2.stderr.on('data', (d) => { out2 += d; });
    const kill2 = () => { try { child2.kill('SIGTERM'); } catch (e) { /* nada */ } };
    try {
      let up2 = false;
      for (let i = 0; i < 40; i++) {
        await sleep(250);
        try { if (await get('/api/health') === 200) { up2 = true; break; } } catch (e) { /* reintento */ }
      }
      check('segundo servidor arranca sin simulador', up2, up2 ? '' : out2.slice(-500));
      if (up2) {
        const panelPage = await getText('/panel');
        check('panel trae la sección Gente simulada', panelPage.status === 200 && panelPage.body.includes('Gente simulada') && panelPage.body.includes('btn-sim-fill'), 'status ' + panelPage.status);
        const WebSocket = require('ws');
        let latest = null;
        const gameWs2 = new WebSocket('ws://127.0.0.1:' + PORT + '/ws?role=game');
        const panelWs2 = new WebSocket('ws://127.0.0.1:' + PORT + '/ws?role=panel');
        const ingestWs = new WebSocket('ws://127.0.0.1:' + PORT + '/ingest');
        const waitFor = async (cond, ms) => {
          const t0 = Date.now();
          while (Date.now() - t0 < ms) { if (cond()) return true; await sleep(250); }
          return false;
        };
        await new Promise((resolve) => {
          let opened = 0;
          const onOpen = () => { opened++; if (opened === 3) resolve(); };
          gameWs2.on('open', onOpen);
          panelWs2.on('open', onOpen);
          ingestWs.on('open', onOpen);
          setTimeout(resolve, 5000);
        });
        const track = (buf) => {
          let m;
          try { m = JSON.parse(buf.toString()); } catch (e) { return; }
          if (m.type === 'stats') latest = m;
          if (m.type === 'snapshot' && m.stats) latest = m.stats;
          if (m.type === 'panelState' && m.stats) latest = m.stats;
        };
        gameWs2.on('message', track);
        panelWs2.on('message', track);
        gameWs2.on('error', () => {});
        panelWs2.on('error', () => {});
        ingestWs.on('error', () => {});
        // Una persona real entra por /ingest (fuente genérica, NO simulada).
        ingestWs.send(JSON.stringify({ type: 'join', userId: 'real_prueba_1', username: 'real_prueba_1', nickname: 'Hermana Real' }));
        check('persona real se sienta (real=1, sim=0)',
          await waitFor(() => latest && latest.real === 1 && latest.sim === 0, 6000),
          latest ? 'real=' + latest.real + ' sim=' + latest.sim : 'sin stats');
        panelWs2.send(JSON.stringify({ cmd: 'sim-add', n: 10 }));
        check('sim-add 10 sienta 10 simulados',
          await waitFor(() => latest && latest.sim === 10, 9000),
          latest ? 'sim=' + latest.sim + ' real=' + latest.real : 'sin stats');
        panelWs2.send(JSON.stringify({ cmd: 'sim-fill', n: 25 }));
        check('sim-fill 25 deja 25 simulados',
          await waitFor(() => latest && latest.sim === 25, 10000),
          latest ? 'sim=' + latest.sim : 'sin stats');
        panelWs2.send(JSON.stringify({ cmd: 'sim-remove-all' }));
        check('sim-remove-all saca los simulados y deja a la real',
          await waitFor(() => latest && latest.sim === 0 && latest.real === 1, 12000),
          latest ? 'sim=' + latest.sim + ' real=' + latest.real : 'sin stats');
        gameWs2.close();
        panelWs2.close();
        ingestWs.close();
      }
    } finally {
      kill2();
      await sleep(800);
    }
    // Limpieza: Miguel empieza con la iglesia vacía.
    for (const f of ['state.json', 'blacklist.json']) {
      try { fs.unlinkSync(path.join(ROOT, 'data', f)); } catch (e) { /* nada */ }
    }
  } catch (e) {
    check('prueba del servidor', false, e.message);
  } finally {
    kill();
    await sleep(500);
  }

  console.log(failures === 0 ? '\nTodo bien ✅' : '\n' + failures + ' fallo(s) ❌');
  process.exit(failures === 0 ? 0 : 1);
})();
