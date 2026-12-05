'use strict';
/**
 * SIMULADOR: genera comentarios, likes, regalos, follows y shares falsos
 * para probar el culto sin estar en vivo.
 * Los usuarios son inventados (sim_###). Algunos mensajes de prueba traen
 * groserías/links a propósito para que veas el filtro funcionando en el panel.
 */
const EventEmitter = require('events');
const { pick, rand, randInt } = require('../util');

const FIRST = [
  'Yaneisy', 'Wilkin', 'Yokasta', 'Robertico', 'Mariela', 'Junior', 'Anyelo', 'Daneyri', 'Franchesca', 'Yohanny',
  'Luisito', 'Carmencita', 'Rafelito', 'Nathalia', 'Brayan', 'Kendry', 'Yudelka', 'Manolo', 'Altagracia', 'Jhonny',
  'Yamilet', 'Pedrito', 'Yeimy', 'Esmeralda', 'Darlin', 'Cristian', 'Leidy', 'Maritza', 'Osvaldo', 'Yesenia',
  'Domingo', 'Ramona', 'Fausto', 'Lucía', 'Andrés', 'Camila', 'Valentina', 'Mateo', 'Ximena', 'Diego', 'Sofía',
  'Alejandro', 'Isabella', 'Juancito', 'Cachita', 'Chichí', 'Tato', 'Melvin', 'Yunior', 'Wendy', 'Keila', 'Arismendy',
  'Dulce', 'Belkis', 'Nelson', 'Milagros', 'Ángel', 'Rosaura', 'Fernando', 'Gabriela', 'Héctor', 'Inés', 'Joselito'
];
const STYLES = [
  (n) => n,
  (n) => n + ' RD',
  (n) => n + ' 🌸',
  (n) => n + '_' + randInt(10, 99),
  (n) => 'La ' + n,
  (n) => n + ' 🇩🇴',
  (n) => n + ' 🇵🇷',
  (n) => n + ' 🇲🇽',
  (n) => n + ' 🇨🇴',
  (n) => n + ' 🇻🇪',
  (n) => 'Hna. ' + n,
  (n) => 'Hno. ' + n,
  (n) => n + ' ✨'
];
const FANCY = ['𝓜𝓪𝓻𝓲𝓮𝓵𝓪', 'ʏᴀɴᴇɪsʏ', 'Ⓦⓘⓛⓚⓘⓝ', '𝐉𝐔𝐍𝐈𝐎𝐑', 'Ｃａｍｉｌａ'];
const BAD_NICKS = ['El Pendejo 23', 'sigueme en youtube'];

const CHAT = [
  'amén', 'aleluya', '¡Amén! 🙏', '¡Aleluya! 🎶', 'gloria a Dios', 'Dios les bendiga a todos',
  'saludos desde el barrio', 'bendiciones hermanos', 'qué linda está la iglesia', 'llegué, ¡amén!',
  'buenas noches a todos', 'qué palabra tan linda', 'eso es verdad pastor', 'amén, lo recibo 🙏',
  'saludos desde Santiago', 'hola desde Nueva York 👋', 'qué bonito se ve el culto', 'yo me siento atrás',
  'saludos a mi mamá', 'Dios es bueno', 'orén por mí por favor', 'qué gozo hay aquí',
  'me encanta esta iglesia', 'ahí estoy yo 😄', 'ese soy yo', 'jajaja qué bendición',
  'saludos desde Puerto Rico 🇵🇷', 'desde México los saludo', 'aquí en el trabajo viendo el live',
  'no me saquen porfa', 'yo me quedo hasta el final', 'qué coro más lindo', 'canten otra',
  'la banda suena tremendo', 'oración por mi familia', 'Dios tiene el control', 'amén y amén'
];
const BAD = [
  'visita mi canal de youtube', 'mi wasap 809 555 1234', 'eres un p3nd3j0', 'entra a www.ejemplo.com',
  '@otracuenta sígueme', 'p u t a', 'ese pastor es un c4br0n', 'agrégame al insta jaja'
];
const COMMANDS = {
  amen: ['amén', 'AMÉN', 'amen', '¡amén!', 'amén 🙏', 'AMENNN'],
  aleluya: ['aleluya', 'ALELUYA', '¡aleluya!', 'aleluya 🎶', 'gloria a Dios', 'GLORIA'],
  cantar: ['canta', 'canten', 'alabanza', 'coro', 'cantemos'],
  orar: ['ora', 'oren', 'oración', 'oremos', 'ora por mí'],
  meVoy: ['me voy', 'me voy ya', 'chao', 'adiós']
};
const GIFTS = [
  { name: 'Rose', coins: 1, w: 50, streak: true },
  { name: 'Rosa', coins: 1, w: 20, streak: true },
  { name: 'Finger Heart', coins: 5, w: 12, streak: true },
  { name: 'Heart', coins: 10, w: 10, streak: false },
  { name: 'Corazón', coins: 30, w: 5, streak: false },
  { name: 'Perfume', coins: 20, w: 5, streak: false },
  { name: 'Corona', coins: 300, w: 1.5, streak: false },
  { name: 'Galaxy', coins: 1000, w: 0.8, streak: false }
];

function poisson(lambda) {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * (Math.random() * 2 - 1)));
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}

class Simulator extends EventEmitter {
  constructor(cfg, getContext) {
    super();
    this.cfg = cfg;
    this.getContext = getContext || (() => ({}));
    this.timer = null;
    this.users = [];
    const n = Math.max(10, cfg.users || 70);
    for (let i = 0; i < n; i++) {
      let nick = pick(STYLES)(pick(FIRST));
      if (i % 23 === 7) nick = pick(FANCY);
      if (cfg.testBadMessages && i === 41) nick = BAD_NICKS[0];
      if (cfg.testBadMessages && i === 53) nick = BAD_NICKS[1];
      this.users.push({ userId: 'sim_' + (1000 + i), username: 'sim_user_' + (1000 + i), nickname: nick });
    }
    this.activeCount = Math.min(this.users.length, 18);
    this.viewers = Math.round((cfg.viewersMin + cfg.viewersMax) / 2);
    this.burst = { perSec: 0, left: 0 };
    this.engaged = new Map();
    this.viewersT = 0;
  }

  get running() { return !!this.timer; }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this._step(0.25), 250);
    this.emit('status', { running: true });
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.emit('status', { running: false });
  }

  /** Ráfaga de prueba: perSec comentarios por segundo durante seconds. */
  startBurst(perSec, seconds) {
    this.burst = { perSec: perSec || 50, left: seconds || 3 };
    if (!this.timer) this.start();
  }

  _user() {
    if (this.activeCount < this.users.length && Math.random() < 0.08) this.activeCount++;
    return this.users[Math.floor(Math.random() * this.activeCount)];
  }

  _send(type, user, extra) {
    this.emit('event', Object.assign({
      type,
      userId: user.userId,
      username: user.username,
      nickname: user.nickname,
      timestamp: Date.now(),
      source: 'sim'
    }, extra || {}));
  }

  _comment(ctx) {
    const u = this._user();
    let text = pick(CHAT);
    // Si el modo actual pide cantar/orar, el chat simulado responde a eso.
    const mode = ctx.mode;
    if (mode === 'alabanza' && Math.random() < 0.5) text = pick(COMMANDS.cantar);
    else if (mode === 'oracion' && Math.random() < 0.4) text = pick(COMMANDS.orar);
    else if (Math.random() < 0.3) text = Math.random() < 0.5 ? pick(COMMANDS.amen) : pick(COMMANDS.aleluya);
    if (Math.random() < 0.02) text = 'me voy';
    if (this.cfg.testBadMessages && Math.random() < 0.035) text = pick(BAD);
    this._send('comment', u, { text });
  }

  _step(dt) {
    const c = this.cfg;
    const ctx = this.getContext() || {};
    let comments = poisson((c.commentsPerMinute / 60) * dt);
    if (this.burst.left > 0) {
      comments += Math.round(this.burst.perSec * dt);
      this.burst.left -= dt;
    }
    for (let i = 0; i < comments; i++) this._comment(ctx);

    const likeEvents = poisson((c.likesPerMinute / 60) * dt / 6);
    for (let i = 0; i < likeEvents; i++) this._send('like', this._user(), { likeCount: randInt(1, 12) });

    if (Math.random() < (c.giftsPerMinute / 60) * dt) {
      const total = GIFTS.reduce((s, g) => s + g.w, 0);
      let r = Math.random() * total;
      let g = GIFTS[0];
      for (const x of GIFTS) { r -= x.w; if (r <= 0) { g = x; break; } }
      this._send('gift', this._user(), { giftName: g.name, giftCoins: g.coins, repeatCount: g.streak ? randInt(1, 15) : 1 });
    }
    if (Math.random() < (c.followsPerMinute / 60) * dt) this._send('follow', this._user());
    if (Math.random() < (c.sharesPerMinute / 60) * dt) this._send('share', this._user());
    if (Math.random() < (c.joinsPerMinute / 60) * dt) this._send('join', this._user());

    this.viewersT -= dt;
    if (this.viewersT <= 0) {
      this.viewersT = 5;
      this.viewers = Math.round(Math.min(c.viewersMax, Math.max(c.viewersMin, this.viewers + rand(-8, 8))));
      this.emit('event', { type: 'viewers', viewerCount: this.viewers, timestamp: Date.now(), source: 'sim' });
    }
  }
}

module.exports = { Simulator };
