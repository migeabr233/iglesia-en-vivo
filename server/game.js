'use strict';
/**
 * LÓGICA DEL CULTO (fuente única de verdad, vive en el servidor)
 * El navegador solo dibuja y anima. Así, si recargas la fuente de OBS,
 * la iglesia vuelve con la misma gente, el mismo modo y los mismos likes.
 *
 * - 12 filas x 14 asientos = 168 asientos (tipo cine/anfiteatro).
 * - Quien comenta entra por la puerta, camina por el pasillo y se sienta.
 * - 5 modos: Prédica, Alabanza, Gozo, Lectura de la Biblia, Oración.
 * - Regalos SOLO cosméticos y de agradecimiento: nunca premios, nunca azar.
 */
const EventEmitter = require('events');
const { Director } = require('./director');
const { tierFor } = require('./gifts');
const { rand, pick, sample, fill, todayKey, clamp, hashStr } = require('./util');
const { truncate, skel } = require('./moderation');

const SHOUTS = { amen: '¡Amén!', aleluya: '¡Aleluya!' };
const MEDALS = ['🥇', '🥈', '🥉', '4.', '5.'];
const MEN_COLORS = ['#1d70b8', '#222222', '#f5f5f5'];
const WOMEN_COLORS = ['#7b2fbe', '#e75480', '#a64ac9', '#ff8fb3'];
// Nombres para la gente simulada que el host mete desde el panel.
const SIM_NAMES = [
  'Yaneisy', 'Wilkin', 'Yokasta', 'Mariela', 'Junior', 'Anyelo', 'Daneyri', 'Franchesca',
  'Luisito', 'Carmencita', 'Rafelito', 'Nathalia', 'Brayan', 'Kendry', 'Yudelka', 'Manolo',
  'Altagracia', 'Jhonny', 'Yamilet', 'Pedrito', 'Yeimy', 'Esmeralda', 'Darlin', 'Cristian',
  'Leidy', 'Maritza', 'Osvaldo', 'Yesenia', 'Domingo', 'Ramona', 'Fausto', 'Lucía',
  'Andrés', 'Camila', 'Valentina', 'Mateo', 'Ximena', 'Diego', 'Sofía', 'Alejandro',
  'Isabella', 'Juancito', 'Cachita', 'Tato', 'Melvin', 'Yunior', 'Wendy', 'Keila',
  'Dulce', 'Belkis', 'Nelson', 'Milagros', 'Ángel', 'Rosaura', 'Fernando', 'Gabriela'
];
const FRONT_ROW = 0; // primera fila = asiento de honra (regalo Corazón)

const nowSec = () => Date.now() / 1000;
const fmtNum = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

class Game extends EventEmitter {
  constructor(opts) {
    super();
    this.cfg = opts.config;
    this.frases = opts.frases || {};
    this.versiculos = opts.versiculos || [];
    this.mod = opts.moderation;
    this.store = opts.store;
    this.log = opts.log || console;

    this.rows = this.cfg.church.rows;
    this.seatsPerRow = this.cfg.church.seatsPerRow;
    this.capacity = this.rows * this.seatsPerRow; // 168

    this.clock = 0; // segundos de juego (no avanza en pausa)
    this.timers = [];
    this.people = new Map(); // id -> persona sentada
    this.slots = new Array(this.capacity).fill(null);
    this.queue = []; // fila en la puerta cuando está llena
    this.users = new Map(); // id -> perfil del espectador
    this.blacklist = new Map();
    this.blUsernames = new Set();
    this.viewers = 0;
    this.likes = { session: 0 };
    this.likeIds = new Set();
    this.likesDirty = false;
    this.goalsReached = [];
    this.milestonesReached = [];
    this.paused = false;
    this.sound = this.cfg.audio.enabled !== false;
    this.sermonPlaying = false;
    this.day = { date: todayKey(), counts: {} };
    this.dayT = 0.12;
    this.log30 = [];
    this.fullMsgAt = -999;
    this.rankingT = 0;
    this.pastorT = 8; // primera frase del pastor a los 8 s
    this.verseT = 5; // primer versículo a los 5 s
    this.verseIdx = -1;
    this.currentVerse = null;
    this.secT = 0;
    this.flushT = 0;
    this.statsT = 0;
    this.panelT = 0;
    this.saveT = 0;
    this.panelDirty = true;
    this.restored = false;
    this.simSeq = 0; // contador para ids únicos de gente simulada del panel

    this.director = new Director(this);
    this._loadBlacklist(this.store ? this.store.loadBlacklist() : []);
    this._restore(this.store ? this.store.load() : {});
    this._nextVerse(true);
  }

  // ------------------------------------------------------------------ infra
  emitMsg(msg) { this.emit('msg', msg); }
  emitPanel(msg) { this.emit('panel', msg); }

  later(sec, fn) { this.timers.push({ at: this.clock + Math.max(0, sec), fn }); }

  _runTimers() {
    if (!this.timers.length) return;
    const due = [];
    const keep = [];
    for (const t of this.timers) (t.at <= this.clock ? due : keep).push(t);
    if (!due.length) return;
    this.timers = keep;
    due.sort((a, b) => a.at - b.at);
    for (const t of due) {
      try { t.fn(); } catch (e) { this.log.error('Error en temporizador:', e); }
    }
  }

  phraseList(key) {
    const l = this.frases[key];
    return Array.isArray(l) ? l : [];
  }

  phrase(key, vars) {
    const l = this.phraseList(key);
    return l.length ? fill(pick(l), vars || {}) : '';
  }

  toast(text, kind) { if (text) this.emitMsg({ type: 'toast', text, kind: kind || 'info' }); }

  card(kind, title, lines, seconds) {
    this.emitMsg({ type: 'card', kind, title, lines: lines || [], seconds: seconds || 6 });
  }

  pastorSay(text) {
    if (!text) return;
    this.emitMsg({ type: 'say', id: 'pastor', name: 'Pastor', text: truncate(text, 72), kind: 'pastor' });
  }

  /** count personas despiertas dicen una frase de la categoría, después de delay s. */
  react(category, count, delay) {
    this.later(delay || 0, () => {
      const awake = Array.from(this.people.values()).filter((p) => !p.sleeping);
      if (!awake.length) return;
      const chosen = sample(awake, count);
      const lines = sample(this.phraseList(category), chosen.length);
      chosen.forEach((p, i) => {
        this.later(i * 0.6, () => {
          if (!this.people.has(p.id)) return;
          const text = lines[i] || this.phrase(category);
          if (text) this.emitMsg({ type: 'say', id: p.id, name: this._nameOf(p), text, kind: 'react' });
        });
      });
    });
  }

  _nameOf(p) {
    const u = this.users.get(p.id);
    return (u && u.name) || p.name || 'Hermano';
  }

  _pub(p) {
    const u = this.users.get(p.id) || {};
    return {
      id: p.id,
      name: u.name || p.name || 'Hermano',
      slot: p.slot,
      row: p.row,
      seat: p.seat,
      gender: p.gender,
      color: p.color,
      vip: this.vip && this.vip.id === p.id,
      sleeping: !!p.sleeping,
      frequent: !!u.frequent,
      simulated: !!p.simulated,
      cap: u.cap == null ? null : u.cap,
      glasses: !!u.glasses,
      rose: !!u.rose,
      crown: !!u.crown,
      item: p.item || null,
      isHermano: !!p.isHermano,
      owner: p.owner || null
    };
  }

  _pubQ(q) {
    const u = this.users.get(q.id) || {};
    return { id: q.id, name: u.name || q.name, frequent: !!u.frequent };
  }

  pupdate(p) {
    this.emitMsg({ type: 'pupdate', p: this._pub(p) });
    this.panelDirty = true;
  }

  _emitQueue() {
    this.emitMsg({ type: 'queue', queue: this.queue.slice(0, 60).map((q) => this._pubQ(q)), total: this.queue.length });
    this.panelDirty = true;
  }

  _control() {
    this.emitMsg({ type: 'control', paused: this.paused, sound: this.sound, sermonPlaying: this.sermonPlaying });
    this.panelDirty = true;
  }

  // ------------------------------------------------------------------ usuarios
  _user(id, username, name) {
    let u = this.users.get(id);
    if (!u) {
      u = {
        id, uid: username || '', name: name || 'Hermano', frequent: false, cap: null, glasses: false,
        rose: false, crown: false, smallGifts: 0, vipPending: false, msgs: 0, isHermano: false, owner: null,
        simulated: false,
        lastBubbleAt: -1e9, lastSkel: '', lastShoutAt: -1e9, lastShareAt: -1e9
      };
      this.users.set(id, u);
      if (this.users.size > 3000) this._pruneUsers();
    } else if (name && u.name !== name) {
      u.name = name;
      const p = this.people.get(id);
      if (p) this.pupdate(p);
    }
    if (username) u.uid = username;
    return u;
  }

  _pruneUsers() {
    const keep = new Set([...this.people.keys(), ...this.queue.map((q) => q.id), ...((this.vip && this.vip.queue) || [])]);
    for (const id of this.users.keys()) {
      if (this.users.size <= 2000) break;
      if (!keep.has(id)) this.users.delete(id);
    }
  }

  isBlocked(userId, username) {
    if (this.blacklist.has(String(userId))) return true;
    return !!(username && this.blUsernames.has(String(username).toLowerCase()));
  }

  _loadBlacklist(list) {
    this.blacklist.clear();
    this.blUsernames.clear();
    for (const e of list || []) {
      if (!e || !e.userId) continue;
      this.blacklist.set(String(e.userId), e);
      if (e.username) this.blUsernames.add(String(e.username).toLowerCase());
    }
  }

  _saveBlacklist() {
    if (this.store) this.store.saveBlacklist(Array.from(this.blacklist.values()));
  }

  // ------------------------------------------------------------------ entrada de eventos
  /** Evento normalizado: { type, userId, username, nickname, text, likeCount, giftName, giftCoins, repeatCount, viewerCount } */
  ingest(ev) {
    if (!ev || typeof ev !== 'object') return;
    const type = ev.type;
    if (type === 'viewers') {
      this.viewers = Math.max(0, Math.floor(Number(ev.viewerCount) || 0));
      return;
    }
    const userId = String(ev.userId || ev.username || '').slice(0, 80);
    if (!userId) return;
    if (this.isBlocked(userId, ev.username)) {
      if (type === 'comment') {
        this._logComment({ id: userId, uid: ev.username || '', name: String(ev.nickname || ev.username || userId) }, ev.text, null, true);
      }
      return;
    }
    const name = this.mod.cleanName(ev.nickname, ev.username, userId);
    const user = this._user(userId, ev.username, name);
    // Solo la fuente del simulador marca gente como simulada. La gente real
    // de TikTok (source 'tiktok') o de la entrada genérica nunca se marca.
    if (ev.source === 'sim') user.simulated = true;
    switch (type) {
      case 'comment': return this._onComment(user, ev);
      case 'like': return this._onLike(user, ev);
      case 'gift': return this._onGift(user, ev);
      case 'follow': return this._onFollow(user);
      case 'share': return this._onShare(user);
      case 'join': return this._onJoin(user);
      default: return undefined;
    }
  }

  _logComment(user, raw, res, blockedUser) {
    const e = {
      ts: Date.now(),
      id: user.id,
      user: user.uid || '',
      name: user.name,
      text: String(raw == null ? '' : raw).slice(0, 200),
      shown: res ? res.text : '',
      filtered: !!(blockedUser || (res && (res.blocked || res.masked))),
      reasons: blockedUser ? ['usuario bloqueado'] : (res ? res.reasons : [])
    };
    this.log30.push(e);
    if (this.log30.length > 30) this.log30.shift();
    this.emitPanel({ type: 'log', entry: e });
  }

  _onJoin(user) {
    if (!this.people.has(user.id) && !this.queue.some((q) => q.id === user.id)) this._boardOrQueue(user);
  }

  _onComment(user, ev) {
    const raw = String(ev.text == null ? '' : ev.text);
    const res = this.mod.checkMessage(raw);
    const cmds = this.mod.detectCommands(res.clean);
    this._logComment(user, raw, res, false);

    const wantsOut = cmds.list.includes('meVoy');
    const inQueue = this.queue.some((q) => q.id === user.id);
    if (!this.people.has(user.id) && !inQueue && !wantsOut) this._boardOrQueue(user);

    const p = this.people.get(user.id) || null;
    if (p) {
      p.lastActive = this.clock;
      if (p.sleeping) { p.sleeping = false; this.pupdate(p); }
    }

    let shoutCmd = null;
    let modeCmd = null;
    for (const c of cmds.list) {
      if (c === 'meVoy') { this._requestOut(user, p); continue; }
      if (c === 'amen' || c === 'aleluya') { shoutCmd = shoutCmd || c; continue; }
      if (c === 'cantar') { modeCmd = 'alabanza'; continue; }
      if (c === 'orar') { modeCmd = 'oracion'; continue; }
    }
    if (modeCmd) this.director.request(modeCmd);

    if (res.blocked || !res.text) {
      if (shoutCmd) this._shout(user, shoutCmd);
      return;
    }
    if (shoutCmd && cmds.pure) { this._shout(user, shoutCmd); return; }
    if (shoutCmd) this._shout(user, shoutCmd);

    const t = nowSec();
    if (t - user.lastBubbleAt < this.cfg.people.userCooldownSec) return;
    const sk = skel(res.clean, false);
    if (sk && sk === user.lastSkel && t - user.lastBubbleAt < this.cfg.people.duplicateWindowSec) return;
    user.lastBubbleAt = t;
    user.lastSkel = sk;
    this.emitMsg({ type: 'say', id: user.id, name: user.name, text: res.text, kind: 'user' });
    this._countRanking(user);
  }

  _shout(user, cmd) {
    const t = nowSec();
    if (!cmd || t - user.lastShoutAt < 1) return;
    user.lastShoutAt = t;
    this.emitMsg({ type: 'shout', id: user.id, text: SHOUTS[cmd] || '¡Amén!' });
    if (cmd === 'aleluya') this.emitMsg({ type: 'fx', kind: 'notes', id: user.id });
  }

  _requestOut(user, p) {
    if (p) {
      this.alight(p.id, 'request');
      return;
    }
    const qi = this.queue.findIndex((q) => q.id === user.id);
    if (qi >= 0) {
      this.queue.splice(qi, 1);
      this._emitQueue();
      this.toast(`${user.name} se fue de la puerta. Bendiciones.`, 'info');
    }
  }

  _countRanking(user) {
    const key = todayKey();
    if (this.day.date !== key) this.day = { date: key, counts: {} };
    let c = this.day.counts[user.id];
    if (!c) {
      c = { name: user.name, n: 0 };
      this.day.counts[user.id] = c;
    }
    c.name = user.name;
    c.n++;
    user.msgs++;
  }

  rankingTop(n) {
    return Object.values(this.day.counts).sort((a, b) => b.n - a.n).slice(0, n);
  }

  showRanking(force) {
    const r = this.cfg.ranking;
    const top = this.rankingTop(Math.min(5, r.top || 3)).filter((x) => force || x.n >= (r.minMessages || 1));
    if (!top.length) return false;
    this.card('ranking', 'HERMANO DEL DÍA', top.map((x, i) => `${MEDALS[i]} ${x.name} · ${x.n} ${x.n === 1 ? 'mensaje' : 'mensajes'}`), 7);
    return true;
  }

  // ------------------------------------------------------------------ entrar / salir
  _freeSlot() {
    // Primera fila se reserva para los de honra (Corazón), pero si no hay
    // nadie esperando honra, cualquiera puede sentarse ahí.
    for (let i = 0; i < this.capacity; i++) if (!this.slots[i]) return i;
    return -1;
  }

  _freeFrontSlot() {
    for (let i = 0; i < this.seatsPerRow; i++) if (!this.slots[i]) return i;
    return -1;
  }

  _boardOrQueue(user) {
    if (this.people.has(user.id) || this.queue.some((q) => q.id === user.id)) return;
    if (!this.queue.length && this._freeSlot() >= 0) {
      this._board(user, false);
      return;
    }
    if (this.queue.length < this.cfg.church.queueMax) {
      this.queue.push({ id: user.id, name: user.name, since: this.clock });
      this._emitQueue();
      if (this.clock - this.fullMsgAt > 45) {
        this.fullMsgAt = this.clock;
        this.pastorSay(this.phrase('bienvenida_lleno'));
      }
    }
  }

  _board(user, fromQueue, frontRow) {
    let slot = frontRow ? this._freeFrontSlot() : this._freeSlot();
    if (slot < 0) slot = this._freeSlot();
    if (slot < 0) return null;
    const h = hashStr(user.id);
    const gender = h % 2 === 0 ? 'hombre' : 'mujer';
    const color = gender === 'hombre'
      ? MEN_COLORS[h % MEN_COLORS.length]
      : WOMEN_COLORS[h % WOMEN_COLORS.length];
    const row = Math.floor(slot / this.seatsPerRow);
    const seat = slot % this.seatsPerRow;
    const p = {
      id: user.id, name: user.name, slot, row, seat, gender, color,
      boardedAt: this.clock, lastActive: this.clock,
      sleeping: false, item: null, isHermano: !!user.isHermano, owner: user.owner || null, hermanoId: null,
      simulated: !!user.simulated
    };
    this.people.set(p.id, p);
    this.slots[slot] = p.id;
    this.emitMsg({ type: 'board', p: this._pub(p), fromQueue: !!fromQueue });
    this.panelDirty = true;
    this.pastorSay(this.phrase('bienvenida', { name: user.name }));
    this._checkMilestones();
    if (user.vipPending) {
      user.vipPending = false;
      this.makeVip(p.id);
    }
    return p;
  }

  alight(id, reason) {
    const p = this.people.get(id);
    if (!p) return false;
    const name = this._nameOf(p);
    this.people.delete(id);
    if (this.slots[p.slot] === id) this.slots[p.slot] = null;
    if (this.vip) this.vip.queue = this.vip.queue.filter((x) => x !== id);
    const wasVip = this.vip && this.vip.id === id;
    if (wasVip) this.vip.id = null;
    this.emitMsg({ type: 'alight', id, reason, name });
    if (reason === 'request') this.toast(`${name} se fue. ¡Dios te bendiga! 🙏`, 'info');
    else if (reason === 'kick') this.toast(`${name} salió de la iglesia.`, 'info');
    if (p.hermanoId && this.people.has(p.hermanoId)) this.alight(p.hermanoId, 'hermano');
    if (p.isHermano && p.owner) {
      const o = this.people.get(p.owner);
      if (o && o.hermanoId === id) o.hermanoId = null;
    }
    if (wasVip) this._nextVip();
    this._boardQueue();
    this.panelDirty = true;
    return true;
  }

  _boardQueue() {
    while (this.queue.length && this._freeSlot() >= 0) {
      const q = this.queue.shift();
      const user = this.users.get(q.id) || this._user(q.id, '', q.name);
      if (!this.people.has(q.id)) this._board(user, true);
    }
    this._emitQueue();
  }

  // ------------------------------------------------------------------ gente simulada (la controla el host desde el panel)
  /** Cuánta gente sentada/en puerta es simulada y cuánta es real. */
  simCounts() {
    let sim = 0, real = 0, simQ = 0, realQ = 0;
    for (const p of this.people.values()) (p.simulated ? sim++ : real++);
    for (const q of this.queue) {
      const u = this.users.get(q.id);
      (u && u.simulated ? simQ++ : realQ++);
    }
    return { sim, real, simQ, realQ };
  }

  _simName() {
    const taken = new Set(Array.from(this.people.values()).map((p) => this._nameOf(p)));
    let base = pick(SIM_NAMES);
    let name = base;
    let k = 2;
    while (taken.has(name)) { name = base + ' ' + (k++); }
    return name;
  }

  /** Mete N personas simuladas, de a pocas por segundo para que se vea la entrada caminando. */
  addSimulated(n) {
    n = Math.max(0, Math.min(this.capacity, Math.floor(Number(n) || 0)));
    for (let i = 0; i < n; i++) {
      const id = 'sim_panel_' + (++this.simSeq) + '_' + Date.now().toString(36);
      const user = this._user(id, id, this._simName());
      user.simulated = true;
      // 0.3 s entre uno y otro: entran caminando, no aparecen todos de golpe.
      this.later(i * 0.3, () => {
        if (!this.people.has(id) && !this.queue.some((q) => q.id === id)) this._boardOrQueue(user);
      });
    }
    this.panelDirty = true;
    return n;
  }

  /** Saca N personas simuladas (primero las de la puerta, luego las sentadas, las últimas en entrar primero). Nunca toca a la gente real. */
  removeSimulated(n) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    let removed = 0;
    for (let i = this.queue.length - 1; i >= 0 && removed < n; i--) {
      const q = this.queue[i];
      const u = this.users.get(q.id);
      if (u && u.simulated) { this.queue.splice(i, 1); removed++; }
    }
    if (removed) this._emitQueue();
    const seated = Array.from(this.people.values())
      .filter((p) => p.simulated)
      .sort((a, b) => b.boardedAt - a.boardedAt);
    let j = 0;
    for (const p of seated) {
      if (removed >= n) break;
      removed++;
      this.later(j * 0.25, () => { if (this.people.has(p.id)) this.alight(p.id, 'sim'); });
      j++;
    }
    this.panelDirty = true;
    return removed;
  }

  /** Deja el total de gente simulada (sentada + en puerta) en el número pedido: mete si falta, saca si sobra. */
  fillSimulated(target) {
    target = Math.max(0, Math.min(this.capacity, Math.floor(Number(target) || 0)));
    const c = this.simCounts();
    const total = c.sim + c.simQ;
    if (total < target) this.addSimulated(target - total);
    else if (total > target) this.removeSimulated(total - target);
    return true;
  }

  removeAllSimulated() {
    const c = this.simCounts();
    return this.removeSimulated(c.sim + c.simQ);
  }

  // ------------------------------------------------------------------ primera fila (honra)
  makeVip(id) {
    const p = this.people.get(id);
    if (!p) return false;
    if (!this.vip) this.vip = { id: null, until: 0, queue: [] };
    const name = this._nameOf(p);
    const secs = this.cfg.gifts.vipMinutes * 60;
    if (this.vip.id === id) {
      this.vip.until = Math.max(this.vip.until, this.clock) + secs;
      this.toast(`${name} sigue en la primera fila 👑`, 'vip');
    } else if (!this.vip.id) {
      this.vip.id = id;
      this.vip.until = this.clock + secs;
      // Si no está en primera fila, lo movemos a un asiento libre de la fila 1.
      const front = this._freeFrontSlot();
      if (front >= 0 && p.slot >= this.seatsPerRow) {
        this.slots[p.slot] = null;
        p.slot = front;
        p.row = 0;
        p.seat = front;
        this.slots[front] = id;
        this.emitMsg({ type: 'move', id, slot: front });
      }
      this.pupdate(p);
      this.toast(`¡${name} pasó a la primera fila! 👑`, 'vip');
    } else if (!this.vip.queue.includes(id)) {
      this.vip.queue.push(id);
      this.toast(`${name} tiene turno para la primera fila 👑`, 'vip');
    }
    this.panelDirty = true;
    return true;
  }

  _vipEnd() {
    const id = this.vip.id;
    this.vip.id = null;
    const p = id && this.people.get(id);
    if (p) this.pupdate(p);
    this._nextVip();
  }

  _nextVip() {
    while (this.vip.queue.length) {
      const id = this.vip.queue.shift();
      const p = this.people.get(id);
      if (p) {
        this.vip.id = id;
        this.vip.until = this.clock + this.cfg.gifts.vipMinutes * 60;
        this.pupdate(p);
        this.toast(`¡${this._nameOf(p)} pasó a la primera fila! 👑`, 'vip');
        return;
      }
    }
  }

  // ------------------------------------------------------------------ versículos y pastor
  _nextVerse(first) {
    if (!this.versiculos.length) return;
    this.verseIdx = (this.verseIdx + 1) % this.versiculos.length;
    this.currentVerse = this.versiculos[this.verseIdx];
    this.emitMsg({ type: 'verse', verse: this.currentVerse, first: !!first });
  }

  _pastorPhrase() {
    const mode = this.director.current ? this.director.current.kind : 'predica';
    const key = mode === 'predica' ? 'pastor_predica'
      : mode === 'alabanza' ? 'pastor_alabanza'
      : mode === 'gozo' ? 'pastor_gozo'
      : mode === 'lectura' ? 'pastor_lectura'
      : mode === 'oracion' ? 'pastor_oracion' : 'pastor_random';
    const text = this.phrase(key) || this.phrase('pastor_random');
    if (text) this.pastorSay(text);
  }

  _checkMilestones() {
    const n = this.people.size;
    for (const m of this.cfg.people.milestones || []) {
      if (n >= m && !this.milestonesReached.includes(m)) {
        this.milestonesReached.push(m);
        this.card('milestone', `¡YA SOMOS ${m} EN LA IGLESIA!`, ['¡Gloria a Dios! 🙏'], 6);
        this.emitMsg({ type: 'fx', kind: 'confetti' });
        this.emitMsg({ type: 'fx', kind: 'applause' });
        this.panelDirty = true;
      }
    }
  }

  // ------------------------------------------------------------------ likes, follows, shares, regalos
  _onLike(user, ev) {
    const n = clamp(Math.floor(Number(ev.likeCount) || 1), 1, 500);
    this.likes.session += n;
    if (this.people.has(user.id) && this.likeIds.size < 12) this.likeIds.add(user.id);
    this.likesDirty = true;
    this._checkGoals();
  }

  _checkGoals() {
    for (const g of this.cfg.likes.goals) {
      if (this.likes.session >= g.likes && !this.goalsReached.includes(g.id)) {
        this.goalsReached.push(g.id);
        this.emitMsg({ type: 'goal', id: g.id, likes: g.likes, label: g.label });
        this.card('goal', `¡META DE ${fmtNum(g.likes)} LIKES!`, [capFirst(g.label) + ' 🎉', '¡Gracias, mi gente!'], 7);
        this.emitMsg({ type: 'fx', kind: 'confetti' });
        this.panelDirty = true;
      }
    }
  }

  _flushLikes() {
    if (!this.likesDirty) return;
    this.likesDirty = false;
    this.emitMsg({
      type: 'likes',
      total: this.likes.session,
      ids: Array.from(this.likeIds)
    });
    this.likeIds.clear();
  }

  _onFollow(user) {
    if (user.frequent) return;
    user.frequent = true;
    const p = this.people.get(user.id);
    if (p) this.pupdate(p);
    this.toast(`¡${user.name} se hizo hermano frecuente! ⭐`, 'follow');
  }

  _onShare(user) {
    const t = nowSec();
    if (t - user.lastShareAt < 60) return;
    user.lastShareAt = t;
    this.toast(`${user.name} trajo un hermano 🤝`, 'share');
    this._addHermano(user);
  }

  _addHermano(owner) {
    const op = this.people.get(owner.id);
    if (!op || op.isHermano || op.hermanoId) return;
    if (this.queue.length || this._freeSlot() < 0) return;
    const pid = 'hermano:' + owner.id;
    if (this.people.has(pid)) return;
    const pu = this._user(pid, '', truncate('Hermano de ' + owner.name, this.cfg.people.nameMaxChars));
    pu.isHermano = true;
    pu.owner = owner.id;
    pu.simulated = !!owner.simulated; // el hermano de un simulado también es simulado
    const p = this._board(pu, false);
    if (p) op.hermanoId = pid;
  }

  _onGift(user, ev) {
    const giftName = this.mod.cleanGiftName(ev.giftName);
    const coins = Math.max(0, Number(ev.giftCoins) || 0);
    const rep = clamp(Math.floor(Number(ev.repeatCount) || 1), 1, 100000);
    const tier = tierFor(this.cfg.gifts, ev.giftName, coins, rep);
    const p = this.people.get(user.id);

    // Agradecimiento para cualquier regalo (solo reconocimiento, nunca premio).
    this.toast(`¡Gracias, ${user.name}! 🙏 (${giftName}${rep > 1 ? ' x' + rep : ''})`, 'gift');
    this.emitPanel({ type: 'giftLog', entry: { ts: Date.now(), name: user.name, gift: giftName, rep, coins, tier } });

    if (tier === 'pequeno') {
      // Rosa: la persona recibe una rosa (efecto visual) + campana.
      user.rose = true;
      user.smallGifts++;
      if (p) this.pupdate(p);
      this.pastorSay(this.phrase('regalo_rosa', { name: user.name }));
      this.emitMsg({ type: 'fx', kind: 'bell', id: user.id, name: user.name });
    } else if (tier === 'mediano') {
      // Corazón: primera fila por 5 minutos.
      if (p) this.makeVip(p.id);
      else {
        user.vipPending = true;
        this.toast(`${user.name} tiene la primera fila guardada para cuando entre 👑`, 'vip');
      }
      this.pastorSay(this.phrase('regalo_corazon', { name: user.name }));
    } else if (tier === 'grande') {
      // Corona: lluvia dorada + aplausos + campanas. Solo honra, sin premio.
      user.crown = true;
      if (p) this.pupdate(p);
      this.card('gift_big', `¡${user.name} mandó una corona! 👑`, ['¡Lluvia dorada de bendición! ¡Dios te bendiga!'], 6);
      this.pastorSay(this.phrase('regalo_corona', { name: user.name }));
      this.emitMsg({ type: 'fx', kind: 'goldenRain' });
      this.emitMsg({ type: 'fx', kind: 'confetti' });
      this.emitMsg({ type: 'fx', kind: 'applause' });
    }
  }

  // ------------------------------------------------------------------ comandos del panel
  command(c) {
    if (!c || typeof c !== 'object') return false;
    switch (c.cmd) {
      case 'mode': return this.director.manual(String(c.mode || ''));
      case 'nextVerse': this._nextVerse(false); return true;
      case 'sermon': {
        this.sermonPlaying = c.on == null ? !this.sermonPlaying : !!c.on;
        this.emitMsg({ type: 'sermon', playing: this.sermonPlaying });
        this._control();
        return true;
      }
      case 'pause': this.setPaused(c.on == null ? !this.paused : !!c.on); return true;
      case 'sound': this.sound = c.on == null ? !this.sound : !!c.on; this._control(); return true;
      case 'clearBubbles': this.emitMsg({ type: 'clearBubbles' }); return true;
      case 'resetRound': this.resetRound(); return true;
      case 'kick': return this.alight(String(c.id), 'kick');
      case 'block': return this.block(String(c.id), c.name, c.user);
      case 'unblock': return this.unblock(String(c.id));
      case 'vip': return this.makeVip(String(c.id));
      case 'ranking': return this.showRanking(true);
      case 'sim-add': this.addSimulated(c.n); return true;
      case 'sim-fill': return this.fillSimulated(c.n);
      case 'sim-remove': this.removeSimulated(c.n); return true;
      case 'sim-remove-all': this.removeAllSimulated(); return true;
      case 'announce': {
        const t = this.mod.cleanHostText(c.text, 140);
        if (!t) return false;
        this.card('announce', '📢 ANUNCIO DEL PASTOR', [t], 9);
        return true;
      }
      default: return false;
    }
  }

  setPaused(on) {
    this.paused = !!on;
    this._control();
  }

  block(id, name, username) {
    const u = this.users.get(id);
    const entry = {
      userId: id,
      username: (u && u.uid) || username || '',
      name: (u && u.name) || name || id,
      at: new Date().toISOString()
    };
    this.blacklist.set(id, entry);
    if (entry.username) this.blUsernames.add(entry.username.toLowerCase());
    if (this.people.has(id)) this.alight(id, 'block');
    const qi = this.queue.findIndex((q) => q.id === id);
    if (qi >= 0) { this.queue.splice(qi, 1); this._emitQueue(); }
    if (this.day.counts[id]) delete this.day.counts[id];
    this._saveBlacklist();
    this.panelDirty = true;
    return true;
  }

  unblock(id) {
    const e = this.blacklist.get(id);
    if (!e) return false;
    this.blacklist.delete(id);
    if (e.username) this.blUsernames.delete(String(e.username).toLowerCase());
    this._saveBlacklist();
    this.panelDirty = true;
    return true;
  }

  resetRound() {
    this.timers = [];
    this.people.clear();
    this.slots.fill(null);
    this.queue = [];
    this.vip = { id: null, until: 0, queue: [] };
    this.likes = { session: 0 };
    this.goalsReached = [];
    this.milestonesReached = [];
    this.sermonPlaying = false;
    this.director = new Director(this);
    this.emit('reset');
    this.panelDirty = true;
    this.save();
  }

  // ------------------------------------------------------------------ reloj
  tick(dt) {
    if (!this.paused) {
      this.clock += dt;
      this._runTimers();
      this.director.tick(dt);
      this.pastorT -= dt;
      if (this.pastorT <= 0) {
        this.pastorT = this.cfg.modes.pastorPhraseSec || 30;
        this._pastorPhrase();
      }
      this.verseT -= dt;
      if (this.verseT <= 0) {
        this.verseT = this.cfg.modes.verseIntervalSec || 25;
        this._nextVerse(false);
      }
      this.secT += dt;
      if (this.secT >= 1) {
        this.secT = 0;
        this._everySecond();
      }
    }
    this.flushT += dt;
    if (this.flushT >= 0.4) { this.flushT = 0; this._flushLikes(); }
    this.statsT += dt;
    if (this.statsT >= 1) { this.statsT = 0; this.emitMsg(this.stats()); }
    this.panelT += dt;
    if (this.panelT >= 0.5 && this.panelDirty) {
      this.panelT = 0;
      this.panelDirty = false;
      this.emitPanel(this.panelState());
    }
    this.saveT += dt;
    if (this.saveT >= 15) { this.saveT = 0; this.save(); }
  }

  _everySecond() {
    const lim = this.cfg.people.sleepAfterMin * 60;
    for (const p of this.people.values()) {
      if (p.isHermano || p.sleeping) continue;
      if (this.clock - p.lastActive > lim) {
        p.sleeping = true;
        this.pupdate(p);
        this.emitMsg({ type: 'fx', kind: 'zzz', id: p.id });
      }
    }
    if (this.vip && this.vip.id && this.clock >= this.vip.until) this._vipEnd();

    this.rankingT += 1;
    if (this.rankingT >= this.cfg.ranking.everySec) {
      this.rankingT = 0;
      this.showRanking(false);
    }
  }

  // ------------------------------------------------------------------ estado público
  stats() {
    const sc = this.simCounts();
    return {
      type: 'stats',
      likes: this.likes.session,
      viewers: this.viewers,
      pax: this.people.size,
      cap: this.capacity,
      queue: this.queue.length,
      sim: sc.sim,
      real: sc.real,
      simQueue: sc.simQ,
      realQueue: sc.realQ,
      mode: this.director.current ? this.director.current.kind : null,
      modeLabel: this.director.current ? this.director.publicState().label : null,
      modeRemaining: this.director.current ? Math.ceil(this.director.current.remaining) : 0,
      verse: this.currentVerse,
      paused: this.paused,
      sound: this.sound,
      sermonPlaying: this.sermonPlaying,
      goalsReached: this.goalsReached,
      milestonesReached: this.milestonesReached
    };
  }

  snapshot(clientCfg) {
    return {
      type: 'snapshot',
      config: clientCfg,
      people: Array.from(this.people.values()).map((p) => this._pub(p)),
      queue: this.queue.slice(0, 60).map((q) => this._pubQ(q)),
      queueTotal: this.queue.length,
      mode: this.director.publicState(),
      verse: this.currentVerse,
      stats: this.stats(),
      paused: this.paused,
      sound: this.sound,
      sermonPlaying: this.sermonPlaying,
      goalsReached: this.goalsReached,
      milestonesReached: this.milestonesReached,
      serverTime: Date.now()
    };
  }

  panelState() {
    return {
      type: 'panelState',
      people: Array.from(this.people.values()).map((p) => {
        const u = this.users.get(p.id) || {};
        return Object.assign(this._pub(p), {
          user: u.uid || '',
          idleSec: Math.round(this.clock - p.lastActive),
          minutes: Math.round((this.clock - p.boardedAt) / 60),
          msgs: u.msgs || 0,
          vipLeft: this.vip && this.vip.id === p.id ? Math.max(0, Math.round(this.vip.until - this.clock)) : 0
        });
      }),
      queue: this.queue.map((q) => this._pubQ(q)),
      blacklist: Array.from(this.blacklist.values()),
      mode: this.director.publicState(),
      verse: this.currentVerse,
      stats: this.stats(),
      ranking: this.rankingTop(5)
    };
  }

  simContext() {
    const m = this.director.publicState();
    return {
      mode: m ? m.kind : null,
      people: this.people.size,
      capacity: this.capacity,
      peopleIds: Array.from(this.people.keys())
    };
  }

  // ------------------------------------------------------------------ guardar / cargar
  serialize() {
    const keepUsers = new Set([...this.people.keys(), ...this.queue.map((q) => q.id), ...((this.vip && this.vip.queue) || [])]);
    const users = [];
    for (const u of this.users.values()) {
      if (keepUsers.has(u.id) || u.frequent || u.cap != null || u.glasses || u.rose || u.crown || u.vipPending) {
        users.push({
          id: u.id, uid: u.uid, name: u.name, frequent: u.frequent, cap: u.cap, glasses: u.glasses,
          rose: u.rose, crown: u.crown, smallGifts: u.smallGifts, vipPending: u.vipPending, msgs: u.msgs,
          isHermano: u.isHermano, owner: u.owner, simulated: !!u.simulated
        });
      }
      if (users.length >= 1500) break;
    }
    return {
      version: 1,
      savedAt: Date.now(),
      day: this.day,
      session: {
        people: Array.from(this.people.values()).map((p) => ({
          id: p.id, name: p.name, slot: p.slot, row: p.row, seat: p.seat, gender: p.gender, color: p.color,
          idle: Math.round(this.clock - p.lastActive),
          onboard: Math.round(this.clock - p.boardedAt),
          sleeping: p.sleeping, item: p.item,
          isHermano: p.isHermano, owner: p.owner, hermanoId: p.hermanoId,
          simulated: !!p.simulated
        })),
        queue: this.queue.map((q) => ({ id: q.id, name: q.name })),
        users,
        likes: { session: this.likes.session },
        goalsReached: this.goalsReached,
        milestonesReached: this.milestonesReached,
        verseIdx: this.verseIdx,
        mode: this.director.current ? this.director.current.kind : null,
        sound: this.sound,
        vip: this.vip ? { id: this.vip.id, remaining: Math.max(0, this.vip.until - this.clock), queue: this.vip.queue } : null
      }
    };
  }

  save() {
    if (!this.store) return;
    this.store.save(this.serialize());
  }

  _restore(st) {
    if (!st || typeof st !== 'object') return;
    if (st.day && st.day.date === todayKey() && st.day.counts) this.day = st.day;

    const s = st.session;
    const ageMin = (Date.now() - (Number(st.savedAt) || 0)) / 60000;
    if (!s || ageMin > 45) return;

    for (const u of s.users || []) {
      if (!u || !u.id) continue;
      const nu = this._user(u.id, u.uid, u.name);
      Object.assign(nu, {
        frequent: !!u.frequent, cap: u.cap == null ? null : u.cap, glasses: !!u.glasses,
        rose: !!u.rose, crown: !!u.crown, smallGifts: u.smallGifts || 0, vipPending: !!u.vipPending,
        msgs: u.msgs || 0, isHermano: !!u.isHermano, owner: u.owner || null,
        simulated: !!u.simulated
      });
    }
    for (const sp of s.people || []) {
      if (!sp || !sp.id || this.people.has(sp.id)) continue;
      if (this.isBlocked(sp.id)) continue;
      let slot = Number.isInteger(sp.slot) && sp.slot >= 0 && sp.slot < this.capacity && !this.slots[sp.slot] ? sp.slot : this._freeSlot();
      if (slot < 0) break;
      if (!this.users.has(sp.id)) this._user(sp.id, '', sp.name || 'Hermano');
      const p = {
        id: sp.id, name: sp.name, slot,
        row: Math.floor(slot / this.seatsPerRow), seat: slot % this.seatsPerRow,
        gender: sp.gender || 'hombre', color: sp.color || '#1d70b8',
        boardedAt: -(Number(sp.onboard) || 0),
        lastActive: -(Number(sp.idle) || 0),
        sleeping: !!sp.sleeping, item: sp.item || null,
        isHermano: !!sp.isHermano, owner: sp.owner || null, hermanoId: sp.hermanoId || null,
        simulated: !!sp.simulated
      };
      this.people.set(p.id, p);
      this.slots[slot] = p.id;
    }
    for (const q of s.queue || []) {
      if (!q || !q.id || this.people.has(q.id) || this.isBlocked(q.id)) continue;
      if (!this.users.has(q.id)) this._user(q.id, '', q.name || 'Hermano');
      this.queue.push({ id: q.id, name: q.name, since: 0 });
    }
    if (s.likes) this.likes.session = Number(s.likes.session) || 0;
    this.goalsReached = Array.isArray(s.goalsReached) ? s.goalsReached.slice() : [];
    this.milestonesReached = Array.isArray(s.milestonesReached) ? s.milestonesReached.slice() : [];
    if (Number.isInteger(s.verseIdx) && s.verseIdx >= 0 && s.verseIdx < this.versiculos.length) {
      this.verseIdx = s.verseIdx;
      this.currentVerse = this.versiculos[s.verseIdx];
    }
    if (typeof s.sound === 'boolean') this.sound = s.sound;
    if (s.vip && s.vip.id && this.people.has(s.vip.id)) {
      this.vip = { id: s.vip.id, until: Number(s.vip.remaining) || 0, queue: [] };
    }
    if (s.vip && Array.isArray(s.vip.queue)) {
      if (!this.vip) this.vip = { id: null, until: 0, queue: [] };
      this.vip.queue = s.vip.queue.filter((id) => this.people.has(id));
    }
    this.restored = true;
  }
}

module.exports = { Game };
