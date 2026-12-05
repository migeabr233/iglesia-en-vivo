'use strict';
/**
 * Carga de configuración y archivos de datos de Iglesia en Vivo.
 * config.json se mezcla con DEFAULTS: si borras una clave por error,
 * se usa el valor por defecto en vez de romper el juego.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CONFIG_FILE = path.join(ROOT, 'config.json');

const DEFAULTS = {
  _ayuda: 'Configuración de Iglesia en Vivo. Edita los valores y reinicia con "npm start". Cada sección está explicada en README.md.',
  server: { host: '127.0.0.1', port: 8091, panelToken: '' },
  tiktok: {
    username: '', autoConnect: true, signApiKey: '',
    reconnectMinSec: 5, reconnectMaxSec: 60, offlineRetrySec: 30, connectionOptions: {}
  },
  simulator: {
    enabledOnStart: false, commentsPerMinute: 45, likesPerMinute: 400, giftsPerMinute: 1.2,
    followsPerMinute: 1.5, sharesPerMinute: 1, joinsPerMinute: 8, users: 70, defaultFill: 50,
    viewersMin: 25, viewersMax: 140, testBadMessages: true, reactToEvents: true,
    allowWhileTikTokConnected: false
  },
  genericInput: { enabled: true, path: '/ingest', token: '' },
  church: { rows: 12, seatsPerRow: 14, queueMax: 60 },
  modes: {
    autoRotate: true,
    order: ['predica', 'alabanza', 'gozo', 'lectura', 'oracion'],
    durations: { predica: 150, alabanza: 90, gozo: 60, lectura: 60, oracion: 45 },
    pastorPhraseSec: 30, verseIntervalSec: 25
  },
  people: {
    sleepAfterMin: 4, bubbleSeconds: 4.5, maxBubbles: 6, bubbleMaxChars: 60,
    nameMaxChars: 14, userCooldownSec: 6, duplicateWindowSec: 120,
    milestones: [25, 50, 75, 100, 125, 150]
  },
  likes: {
    goals: [
      { likes: 1000, id: 'lluvia', label: 'lluvia dorada de bendición' },
      { likes: 5000, id: 'avivamiento', label: '¡AVIVAMIENTO en la casa!' }
    ]
  },
  gifts: {
    comboTimeoutSec: 8, useComboTotal: true, vipMinutes: 5,
    byName: {
      Rose: 'pequeno', Rosa: 'pequeno', TikTok: 'pequeno', GG: 'pequeno', 'Finger Heart': 'pequeno',
      Perfume: 'mediano', Confetti: 'mediano', 'Hand Hearts': 'mediano', Heart: 'mediano', 'Corazón': 'mediano',
      Galaxy: 'grande', Lion: 'grande', Universe: 'grande', Corona: 'grande', Crown: 'grande'
    },
    byCoins: [
      { min: 1, max: 9, tier: 'pequeno' },
      { min: 10, max: 199, tier: 'mediano' },
      { min: 200, max: 999999999, tier: 'grande' }
    ]
  },
  moderation: {
    badwordsMode: 'replace', blockLinks: true, blockMentions: true, blockPhones: true,
    blockPlatforms: true, maxEmojis: 3,
    platforms: [
      'youtube*', 'yutu*', 'yt', 'kick', 'twitch*', 'instagram*', 'insta', 'ig', 'facebook*', 'face', 'fb',
      'whatsapp*', 'wasap*', 'whatsap*', 'guasap*', 'telegram*', 'snapchat*', 'snap', 'twitter*', 'discord*',
      'onlyfans*', 'trovo*', 'bigo', 'bigolive', 'kwai', 'threads', 'reddit*', 'patreon*'
    ]
  },
  ranking: { everySec: 240, top: 3, minMessages: 3 },
  sermon: { enabled: true, file: 'audio/sermon-pastor-prueba.mp3' },
  audio: {
    enabled: true, master: 0.8, organ: 0.4, bell: 0.5, ding: 0.5,
    drum: 0.45, applause: 0.5, sermon: 0.9, sfx: 0.5
  },
  layout: {
    width: 1080, height: 1920,
    safe: { top: 0, left: 40, right: 60, bottom: 0, bottomRightWidth: 360, bottomRightHeight: 420 },
    minFontPx: 32
  },
  colors: {
    church: { wall: '#f3e5c8', wood: '#7a4a21', woodDark: '#5a3413', carpet: '#a31621', gold: '#ffd23f', stage: '#8d6b3d' },
    ui: { panel: '#1d2b53', accent: '#ffd23f', text: '#ffffff', outline: '#10121f', good: '#06d6a0', bad: '#ef476f' }
  },
  commands: {
    amen: ['amen', 'amén'],
    aleluya: ['aleluya', 'aleluia', 'gloria a dios', 'gloria'],
    cantar: ['canta', 'canten', 'alabanza', 'coro', 'cantemos'],
    orar: ['ora', 'oren', 'oracion', 'oración', 'oremos'],
    meVoy: ['me voy', 'me voy ya', 'salgo', 'me salgo', 'chao', 'adios', 'adiós', 'bye']
  },
  ui: {
    title: 'IGLESIA EN VIVO',
    instructionSeconds: 8,
    instructions: [
      'Comenta para entrar a la iglesia ⛪',
      'Escribe AMÉN 🙏',
      'Escribe ALELUYA 🎶',
      'Dale like ❤️',
      'Escribe ME VOY para salir',
      'Los regalos son solo para honrar 🙏'
    ],
    showSafeAreas: false
  }
};

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function deepMerge(base, over) {
  if (!isObj(base)) return over === undefined ? base : over;
  const out = {};
  for (const k of Object.keys(base)) out[k] = base[k];
  if (!isObj(over)) return out;
  for (const k of Object.keys(over)) {
    if (isObj(base[k]) && isObj(over[k])) out[k] = deepMerge(base[k], over[k]);
    else out[k] = over[k];
  }
  return out;
}

function num(v, def, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function sanitize(cfg) {
  cfg.server.port = Math.round(num(cfg.server.port, 8091, 1, 65535));
  cfg.simulator.defaultFill = Math.round(num(cfg.simulator.defaultFill, 50, 0, 168));
  cfg.church.rows = Math.round(num(cfg.church.rows, 12, 1, 20));
  cfg.church.seatsPerRow = Math.round(num(cfg.church.seatsPerRow, 14, 2, 30));
  cfg.church.queueMax = Math.round(num(cfg.church.queueMax, 60, 0, 500));
  cfg.people.bubbleSeconds = num(cfg.people.bubbleSeconds, 4.5, 2, 15);
  cfg.people.maxBubbles = Math.round(num(cfg.people.maxBubbles, 6, 1, 6));
  cfg.people.bubbleMaxChars = Math.round(num(cfg.people.bubbleMaxChars, 60, 10, 120));
  cfg.people.nameMaxChars = Math.round(num(cfg.people.nameMaxChars, 14, 4, 30));
  cfg.people.sleepAfterMin = num(cfg.people.sleepAfterMin, 4, 0.5, 600);
  cfg.people.userCooldownSec = num(cfg.people.userCooldownSec, 6, 0, 120);
  cfg.moderation.maxEmojis = Math.round(num(cfg.moderation.maxEmojis, 3, 0, 20));
  if (!Array.isArray(cfg.likes.goals)) cfg.likes.goals = [];
  cfg.likes.goals = cfg.likes.goals
    .filter((g) => g && Number(g.likes) > 0)
    .map((g) => ({ likes: Number(g.likes), id: String(g.id || 'meta'), label: String(g.label || '') }))
    .sort((a, b) => a.likes - b.likes);
  if (!Array.isArray(cfg.people.milestones)) cfg.people.milestones = [];
  cfg.people.milestones = cfg.people.milestones.map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (!Array.isArray(cfg.modes.order) || !cfg.modes.order.length) cfg.modes.order = DEFAULTS.modes.order.slice();
  if (!Array.isArray(cfg.ui.instructions) || !cfg.ui.instructions.length) cfg.ui.instructions = DEFAULTS.ui.instructions.slice();
  cfg.tiktok.username = String(cfg.tiktok.username || '').trim().replace(/^@/, '');

  // Variables de entorno (para Render u otro host público). En local, sin
  // PORT, se sigue usando config.json tal cual: 127.0.0.1:8091.
  // Con PORT (Render lo asigna solo): se escucha en 0.0.0.0:$PORT.
  if (process.env.PORT) {
    cfg.server.port = Math.round(num(process.env.PORT, 8091, 1, 65535));
    cfg.server.host = String(process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
  } else if (process.env.HOST) {
    cfg.server.host = String(process.env.HOST).trim() || cfg.server.host;
  }
  // TIKTOK_USERNAME y PANEL_TOKEN (clave del panel) también se pueden poner
  // como variables de entorno en el host, sin tocar config.json.
  if (process.env.TIKTOK_USERNAME) {
    cfg.tiktok.username = String(process.env.TIKTOK_USERNAME).trim().replace(/^@/, '');
  }
  if (process.env.PANEL_TOKEN) {
    cfg.server.panelToken = String(process.env.PANEL_TOKEN);
  }
  return cfg;
}

function loadConfig(file = CONFIG_FILE) {
  let user = {};
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, 'utf8');
    try {
      user = JSON.parse(raw);
    } catch (e) {
      const msg = `\n[config] ERROR: config.json tiene un error de formato JSON:\n  ${e.message}\n` +
        '  Revisa comas, comillas y llaves. Puedes validar el archivo en cualquier validador JSON offline.\n';
      throw new Error(msg);
    }
  }
  return sanitize(deepMerge(DEFAULTS, user));
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (fs.existsSync(file)) console.error(`[datos] No pude leer ${path.basename(file)}: ${e.message}. Uso valores por defecto.`);
    return fallback;
  }
}

function readLines(file) {
  try {
    return fs.readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
  } catch (e) {
    return [];
  }
}

function loadData() {
  const versiculos = readJson(path.join(DATA_DIR, 'versiculos.json'), []);
  const frases = readJson(path.join(DATA_DIR, 'frases-pastor.json'), {});
  const badwords = readLines(path.join(DATA_DIR, 'badwords.txt'));
  return { versiculos: Array.isArray(versiculos) ? versiculos : [], frases, badwords };
}

/** Subconjunto de la configuración que necesita el navegador. */
function clientConfig(cfg) {
  return {
    layout: cfg.layout,
    colors: cfg.colors,
    audio: cfg.audio,
    ui: cfg.ui,
    church: { rows: cfg.church.rows, seatsPerRow: cfg.church.seatsPerRow },
    people: {
      bubbleSeconds: cfg.people.bubbleSeconds,
      maxBubbles: cfg.people.maxBubbles,
      bubbleMaxChars: cfg.people.bubbleMaxChars
    },
    modes: cfg.modes,
    sermon: cfg.sermon,
    likes: { goals: cfg.likes.goals }
  };
}

module.exports = { ROOT, DATA_DIR, PUBLIC_DIR, CONFIG_FILE, DEFAULTS, loadConfig, loadData, readLines, readJson, clientConfig, deepMerge };
