'use strict';
/**
 * ADAPTADOR TIKTOK LIVE (librería npm "tiktok-live-connector")
 *
 * La librería cambió de API entre versiones:
 *   - v1.x  -> clase WebcastPushConnection, datos "planos" (data.uniqueId, data.comment…)
 *   - v2.x  -> clase TikTokLiveConnection + WebcastEvent/ControlEvent, datos con data.user.uniqueId…
 * Este adaptador detecta cuál está instalada y lee los campos de las dos formas.
 * Todo sale normalizado al formato interno:
 *   { type, userId, username, nickname, text, likeCount, giftName, giftCoins, repeatCount, viewerCount, timestamp, source }
 */
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');

let libCache = null;

function readVersion() {
  try {
    let dir = path.dirname(require.resolve('tiktok-live-connector'));
    for (let i = 0; i < 6; i++) {
      const f = path.join(dir, 'package.json');
      if (fs.existsSync(f)) {
        const pj = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (pj.name === 'tiktok-live-connector') return pj.version;
      }
      dir = path.dirname(dir);
    }
  } catch (e) { /* nada */ }
  try {
    const f = path.join(__dirname, '..', '..', 'node_modules', 'tiktok-live-connector', 'package.json');
    return JSON.parse(fs.readFileSync(f, 'utf8')).version;
  } catch (e) { return 'desconocida'; }
}

async function loadLib() {
  if (libCache) return libCache;
  let mod = null;
  let err = null;
  try {
    mod = require('tiktok-live-connector');
  } catch (e) {
    err = e;
  }
  if (!mod && err && err.code !== 'MODULE_NOT_FOUND') {
    try { mod = await import('tiktok-live-connector'); } catch (e2) { err = e2; }
  }
  if (!mod) {
    const notInstalled = err && (err.code === 'MODULE_NOT_FOUND' || err.code === 'ERR_MODULE_NOT_FOUND');
    throw new Error(notInstalled
      ? 'La librería tiktok-live-connector no está instalada. Cierra el juego y ejecuta: npm install tiktok-live-connector'
      : `No pude cargar tiktok-live-connector: ${err && err.message}`);
  }
  const lib = (mod.TikTokLiveConnection || mod.WebcastPushConnection) ? mod : (mod.default || mod);
  const Conn = lib.TikTokLiveConnection || lib.WebcastPushConnection;
  if (!Conn) throw new Error('Versión de tiktok-live-connector no reconocida (no encontré TikTokLiveConnection ni WebcastPushConnection). Revisa el README de la librería.');
  libCache = {
    lib,
    Conn,
    api: lib.TikTokLiveConnection ? 'v2 (TikTokLiveConnection)' : 'v1 (WebcastPushConnection)',
    version: readVersion()
  };
  return libCache;
}

function eventNames(lib) {
  const W = lib.WebcastEvent || {};
  const C = lib.ControlEvent || {};
  return {
    chat: W.CHAT || 'chat',
    gift: W.GIFT || 'gift',
    like: W.LIKE || 'like',
    follow: W.FOLLOW || 'follow',
    share: W.SHARE || 'share',
    member: W.MEMBER || 'member',
    roomUser: W.ROOM_USER || 'roomUser',
    streamEnd: W.STREAM_END || 'streamEnd',
    connected: C.CONNECTED || 'connected',
    disconnected: C.DISCONNECTED || 'disconnected',
    error: C.ERROR || 'error'
  };
}

function pickDef(...vals) {
  for (const v of vals) if (v !== undefined && v !== null && v !== '') return v;
  return undefined;
}

function userOf(d) {
  d = d || {};
  const u = d.user || d.userDetails || {};
  const username = pickDef(u.uniqueId, d.uniqueId, '');
  const userId = pickDef(u.userId, u.id, d.userId, username);
  const nickname = pickDef(u.nickname, d.nickname, username, '');
  return {
    userId: userId != null ? String(userId) : '',
    username: String(username || ''),
    nickname: String(nickname || '')
  };
}

function giftInfo(d) {
  const gd = d.giftDetails || d.gift || {};
  const ext = d.extendedGiftInfo || {};
  const giftId = pickDef(d.giftId, gd.id, gd.giftId, ext.id, 0);
  return {
    giftId,
    giftName: String(pickDef(d.giftName, gd.giftName, gd.name, ext.name, `Regalo ${giftId}`)),
    coins: Number(pickDef(d.diamondCount, gd.diamondCount, gd.diamond_count, ext.diamond_count, 0)) || 0,
    giftType: Number(pickDef(d.giftType, gd.giftType, gd.type, ext.type, 0)) || 0,
    repeatEnd: !!d.repeatEnd,
    repeatCount: Math.max(1, Number(pickDef(d.repeatCount, d.comboCount, 1)) || 1)
  };
}

function errMsg(e) {
  if (!e) return 'error desconocido';
  if (typeof e === 'string') return e;
  if (e.message) return e.message;
  if (e.exception && e.exception.message) return e.exception.message;
  try { return JSON.stringify(e).slice(0, 200); } catch (_) { return String(e); }
}

class TikTokSource extends EventEmitter {
  constructor(cfg, giftsCfg, log) {
    super();
    this.cfg = cfg;
    this.comboTimeoutSec = (giftsCfg && giftsCfg.comboTimeoutSec) || 8;
    this.log = log || console;
    this.username = cfg.username || '';
    this.conn = null;
    this.wanted = false;
    this.state = 'off';
    this.error = '';
    this.attempt = 0;
    this.retryTimer = null;
    this.nextRetryAt = 0;
    this.roomId = '';
    this.info = { version: '', api: '' };
    this.streaks = new Map();
    this.timedOut = new Map();
    this.seen = new Set();
    this.seenQ = [];
  }

  get connected() { return this.state === 'connected'; }

  status() {
    return {
      state: this.state,
      username: this.username,
      error: this.error,
      attempt: this.attempt,
      nextRetrySec: this.nextRetryAt ? Math.max(0, Math.round((this.nextRetryAt - Date.now()) / 1000)) : 0,
      version: this.info.version,
      api: this.info.api,
      roomId: this.roomId
    };
  }

  _setStatus(state, error) {
    this.state = state;
    if (error !== undefined) this.error = error;
    this.emit('status', this.status());
  }

  start(username) {
    if (username) this.username = String(username).trim().replace(/^@/, '');
    if (!this.username) {
      this._setStatus('off', 'Falta tu usuario de TikTok: ponlo en config.json (tiktok.username) o escríbelo en el panel.');
      return;
    }
    this.wanted = true;
    this.attempt = 0;
    this._connect();
  }

  stop() {
    this.wanted = false;
    clearTimeout(this.retryTimer);
    this.nextRetryAt = 0;
    this._teardown();
    this._setStatus('off', '');
  }

  async _connect() {
    clearTimeout(this.retryTimer);
    this.nextRetryAt = 0;
    this._teardown();
    if (!this.wanted) return;
    this._setStatus(this.attempt ? 'reconnecting' : 'connecting', this.attempt ? this.error : '');
    let L;
    try {
      L = await loadLib();
      this.info = { version: L.version, api: L.api };
    } catch (e) {
      this.wanted = false;
      this._setStatus('error', e.message);
      this.log.error(e.message);
      return;
    }
    if (!this.wanted) return;

    const opts = Object.assign({ processInitialData: false, enableExtendedGiftInfo: true }, this.cfg.connectionOptions || {});
    if (this.cfg.signApiKey) {
      opts.signApiKey = this.cfg.signApiKey;
      try {
        if (L.lib.SignConfig) L.lib.SignConfig.apiKey = this.cfg.signApiKey;
        if (L.lib.signatureProvider && L.lib.signatureProvider.config) {
          L.lib.signatureProvider.config.extraParams = Object.assign({}, L.lib.signatureProvider.config.extraParams, { apiKey: this.cfg.signApiKey });
        }
      } catch (e) { /* opcional */ }
    }

    let conn;
    try {
      conn = new L.Conn(this.username, opts);
    } catch (e) {
      this._fail(e);
      return;
    }
    this.conn = conn;
    const E = eventNames(L.lib);
    const mine = (fn) => (...args) => {
      if (this.conn !== conn) return;
      try { fn(...args); } catch (e) { this.log.error('Procesando evento de TikTok:', errMsg(e)); }
    };

    conn.on(E.chat, mine((d) => {
      const id = d && (d.msgId || (d.common && d.common.msgId));
      if (id) {
        const k = String(id);
        if (this.seen.has(k)) return;
        this.seen.add(k);
        this.seenQ.push(k);
        if (this.seenQ.length > 800) this.seen.delete(this.seenQ.shift());
      }
      this._emit('comment', d, { text: String(pickDef(d.comment, d.content, '')) });
    }));
    conn.on(E.like, mine((d) => this._emit('like', d, {
      likeCount: Number(pickDef(d.likeCount, d.count, 1)) || 1,
      totalLikes: Number(pickDef(d.totalLikeCount, d.total, 0)) || 0
    })));
    conn.on(E.gift, mine((d) => this._onGift(d)));
    conn.on(E.follow, mine((d) => this._emit('follow', d, {})));
    conn.on(E.share, mine((d) => this._emit('share', d, {})));
    conn.on(E.member, mine((d) => this._emit('join', d, {})));
    conn.on(E.roomUser, mine((d) => {
      this.emit('event', { type: 'viewers', viewerCount: Number(pickDef(d.viewerCount, d.total, 0)) || 0, timestamp: Date.now(), source: 'tiktok' });
    }));
    conn.on(E.streamEnd, mine(() => {
      this.log.warn('TikTok avisa que el LIVE terminó.');
      this._scheduleRetry('El LIVE terminó', true);
    }));
    conn.on(E.disconnected, mine(() => this._scheduleRetry('Se perdió la conexión con TikTok', false)));
    conn.on(E.error, mine((e) => {
      const msg = errMsg(e);
      this.log.warn('TikTok:', msg);
      this.error = msg;
      this.emit('status', this.status());
    }));

    try {
      const state = await conn.connect();
      if (this.conn !== conn) return;
      this.attempt = 0;
      this.roomId = String((state && (state.roomId || (state.roomInfo && state.roomInfo.id))) || '');
      this._setStatus('connected', '');
      this.log.info(`Conectado al LIVE de @${this.username} (sala ${this.roomId || '?'}) con tiktok-live-connector ${this.info.version} ${this.info.api}`);
    } catch (e) {
      if (this.conn !== conn) return;
      this._fail(e);
    }
  }

  _fail(e) {
    const msg = errMsg(e);
    const offline = /offline|not online|isn't online|is not live|no est[aá] en vivo|LIVE has ended|ended|user_not_found|not found/i.test(msg);
    this.log.warn('No conectó con TikTok:', msg);
    this._scheduleRetry(offline ? `No se encontró un LIVE activo (${msg})` : msg, offline);
  }

  _scheduleRetry(reason, offline) {
    if (!this.wanted) return;
    this._teardown();
    this.attempt++;
    const c = this.cfg;
    const delay = offline
      ? Math.max(5, c.offlineRetrySec || 30)
      : Math.min(c.reconnectMaxSec || 60, (c.reconnectMinSec || 5) * Math.pow(2, Math.min(6, this.attempt - 1)));
    this.nextRetryAt = Date.now() + delay * 1000;
    this._setStatus('reconnecting', `${reason}. Reintento en ${Math.round(delay)} s (intento ${this.attempt})`);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this._connect(), delay * 1000);
  }

  _teardown() {
    const c = this.conn;
    this.conn = null;
    this._flushStreaks();
    if (!c) return;
    try { if (c.removeAllListeners) c.removeAllListeners(); } catch (e) { /* nada */ }
    try { if (c.on) c.on('error', () => {}); } catch (e) { /* nada */ }
    try {
      const r = c.disconnect && c.disconnect();
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (e) { /* nada */ }
  }

  _emit(type, d, extra) {
    const u = userOf(d);
    if (!u.userId && !u.username) return;
    this.emit('event', Object.assign({
      type,
      userId: u.userId || u.username,
      username: u.username,
      nickname: u.nickname,
      timestamp: Date.now(),
      source: 'tiktok'
    }, extra));
  }

  /** Regalos con racha: se suman y se procesan UNA vez al terminar la racha. */
  _onGift(d) {
    const u = userOf(d);
    if (!u.userId && !u.username) return;
    const info = giftInfo(d);
    const key = `${u.userId || u.username}:${info.giftId}`;
    const base = {
      type: 'gift',
      userId: u.userId || u.username,
      username: u.username,
      nickname: u.nickname,
      giftName: info.giftName,
      giftCoins: info.coins,
      timestamp: Date.now(),
      source: 'tiktok'
    };
    if (info.giftType === 1 && !info.repeatEnd) {
      let s = this.streaks.get(key);
      if (!s) {
        s = { base, count: 0, timer: null };
        this.streaks.set(key, s);
      }
      s.base = base;
      s.count = Math.max(s.count, info.repeatCount);
      clearTimeout(s.timer);
      s.timer = setTimeout(() => this._finishStreak(key), this.comboTimeoutSec * 1000);
      return;
    }
    const s = this.streaks.get(key);
    if (s) {
      clearTimeout(s.timer);
      this.streaks.delete(key);
    } else if (info.giftType === 1 && this.timedOut.has(key) && Date.now() - this.timedOut.get(key) < 30000) {
      // La racha ya se procesó por tiempo; no la contamos dos veces.
      this.timedOut.delete(key);
      return;
    }
    const count = Math.max(info.repeatCount, s ? s.count : 0);
    this.emit('event', Object.assign(base, { repeatCount: count }));
  }

  _finishStreak(key) {
    const s = this.streaks.get(key);
    if (!s) return;
    clearTimeout(s.timer);
    this.streaks.delete(key);
    this.timedOut.set(key, Date.now());
    if (this.timedOut.size > 300) this.timedOut.delete(this.timedOut.keys().next().value);
    this.emit('event', Object.assign({}, s.base, { repeatCount: s.count }));
  }

  _flushStreaks() {
    for (const key of Array.from(this.streaks.keys())) this._finishStreak(key);
  }
}

module.exports = { TikTokSource, loadLib, userOf, giftInfo };
