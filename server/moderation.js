'use strict';
/**
 * MODERACIÓN
 * - Limpia el texto (letras "fancy", homoglifos, caracteres invisibles, zalgo, exceso de emojis).
 * - Filtra groserías (badwords.txt) aunque usen números, letras repetidas o letras separadas.
 * - Bloquea links, @menciones, teléfonos y nombres de otras plataformas.
 * - Detecta comandos del chat (parada, pita, empuja…).
 * - Sanea nicknames (si es ofensivo -> "Pasajero N").
 */
const { hashStr } = require('./util');

const SEG = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;

function graphemes(s) {
  if (!s) return [];
  if (SEG) {
    const out = [];
    for (const x of SEG.segment(s)) out.push(x.segment);
    return out;
  }
  return Array.from(s);
}

/** Corta a n "letras visibles" y agrega "…" si se pasa. */
function truncate(s, n) {
  const g = graphemes(s);
  if (g.length <= n) return s;
  return g.slice(0, Math.max(1, n - 1)).join('').trimEnd() + '…';
}

// Letras "small caps", y letras de otros alfabetos que parecen latinas (para esquivar el filtro).
const CHAR_MAP = new Map(Object.entries({
  'ᴀ': 'a', 'ʙ': 'b', 'ᴄ': 'c', 'ᴅ': 'd', 'ᴇ': 'e', 'ꜰ': 'f', 'ɢ': 'g', 'ʜ': 'h', 'ɪ': 'i', 'ᴊ': 'j',
  'ᴋ': 'k', 'ʟ': 'l', 'ᴍ': 'm', 'ɴ': 'n', 'ᴏ': 'o', 'ᴘ': 'p', 'ǫ': 'q', 'ʀ': 'r', 'ꜱ': 's', 'ᴛ': 't',
  'ᴜ': 'u', 'ᴠ': 'v', 'ᴡ': 'w', 'ʏ': 'y', 'ᴢ': 'z',
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's',
  'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'ո': 'n', 'ս': 'u', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h',
  'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T',
  'Х': 'X', 'У': 'Y', 'І': 'I', 'Ј': 'J', 'Ѕ': 'S',
  'α': 'a', 'β': 'b', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u',
  'χ': 'x', 'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P',
  'Τ': 'T', 'Υ': 'Y', 'Χ': 'X', 'Ζ': 'Z',
  'ɑ': 'a', 'ɡ': 'g', 'ı': 'i', 'ȷ': 'j', 'ℓ': 'l', 'ʋ': 'u'
}));

function mapChars(s) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    // Letras en círculo/cuadro negativo (🅐 🅰) -> letra normal
    if (cp >= 0x1F150 && cp <= 0x1F169) { out += String.fromCharCode(65 + cp - 0x1F150); continue; }
    if (cp >= 0x1F170 && cp <= 0x1F189) { out += String.fromCharCode(65 + cp - 0x1F170); continue; }
    const m = CHAR_MAP.get(ch);
    out += m !== undefined ? m : ch;
  }
  return out;
}

const RE_EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const RE_STRIP = /[\p{M}\p{C}]/gu;
// Braille (arte ASCII), símbolos de odio, caracteres de reemplazo, invisibles y de dirección de texto.
const RE_BAD_CHARS = /[⠀-⣿卐卍￼�​‌‎‏‪-‮⁠-⁯﻿]/g;
const RE_LETTER = /\p{L}/u;

/** Texto limpio y legible (para mostrar). */
function cleanText(input, opts) {
  const maxEmojis = opts && opts.maxEmojis != null ? opts.maxEmojis : 3;
  let s = String(input == null ? '' : input);
  if (s.length > 1500) s = s.slice(0, 1500);
  s = s.normalize('NFKC');
  s = mapChars(s);
  s = s.replace(RE_BAD_CHARS, '');
  s = s.replace(/[\r\n\t\v\f\u2028\u2029]+/g, ' ');
  let out = '';
  let emojis = 0;
  for (const g of graphemes(s)) {
    if (RE_EMOJI.test(g)) {
      if (emojis < maxEmojis) out += g;
      emojis++;
      continue;
    }
    out += g.normalize('NFC').replace(RE_STRIP, '');
  }
  out = out.replace(/\s+/g, ' ').trim();
  // "aaaaaaa" -> "aaa" (sin tocar números)
  out = out.replace(/([^\d\s])\1{3,}/gu, '$1$1$1');
  return out;
}

const LEET = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', '$': 's', '€': 'e', '!': 'i', '¡': 'i', '|': 'i', '+': 't'
};

/**
 * "Esqueleto" para comparar: minúsculas, sin tildes, sin signos,
 * letras repetidas juntas -> una sola. leet=true cambia 3->e, 0->o, etc.
 */
function skel(s, leet) {
  const low = String(s == null ? '' : s).toLowerCase().normalize('NFD');
  let out = '';
  for (const ch of low) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x1F1E6 && cp <= 0x1F1FF) { out += String.fromCharCode(97 + cp - 0x1F1E6); continue; }
    if (ch >= 'a' && ch <= 'z') { out += ch; continue; }
    if (leet && LEET[ch]) { out += LEET[ch]; continue; }
    if (cp > 127 && RE_LETTER.test(ch)) out += ch;
  }
  return out.replace(/(.)\1+/gu, '$1');
}

function compileList(lines, opts) {
  const subMinLen = opts && opts.autoSubMinLen ? opts.autoSubMinLen : 0;
  const list = { exact: new Set(), prefix: [], sub: [], phrases: [] };
  for (let raw of lines || []) {
    raw = String(raw).trim();
    if (!raw || raw.startsWith('#')) continue;
    const starStart = raw.startsWith('*');
    const starEnd = raw.endsWith('*');
    const core = raw.replace(/^\*+|\*+$/g, '').trim();
    if (!core) continue;
    if (/\s/.test(core)) {
      const words = core.split(/\s+/).map((w) => skel(w, false)).filter(Boolean);
      if (words.length > 1) list.phrases.push(words);
      else if (words.length === 1) list.exact.add(words[0]);
      continue;
    }
    const k = skel(core, false);
    if (!k || k.length < 2) continue;
    if (starStart && starEnd) list.sub.push(k);
    else if (starEnd) {
      if (subMinLen && k.length >= subMinLen) list.sub.push(k);
      else list.prefix.push(k);
    } else list.exact.add(k);
  }
  return list;
}

function matchWord(list, t) {
  if (!t) return false;
  if (list.exact.has(t)) return true;
  if (t.length > 2 && t.endsWith('s') && list.exact.has(t.slice(0, -1))) return true;
  if (t.length > 3 && t.endsWith('es') && list.exact.has(t.slice(0, -2))) return true;
  for (const p of list.prefix) if (t.startsWith(p)) return true;
  for (const s of list.sub) if (t.includes(s)) return true;
  return false;
}

const RE_PUNCT_ONLY = /^[^\p{L}\p{N}]+$/u;

/** Devuelve un arreglo de true/false: qué palabras del texto caen en la lista. */
function scanTokens(list, tokens) {
  const n = tokens.length;
  const A = tokens.map((t) => skel(t, true));
  const B = tokens.map((t) => skel(t, false));
  const hit = new Array(n).fill(false);
  let any = false;
  for (let i = 0; i < n; i++) {
    if (matchWord(list, A[i]) || matchWord(list, B[i])) { hit[i] = true; any = true; }
  }
  // Letras sueltas: "p u t a", "p.u.t.a" separado por espacios
  let i = 0;
  while (i < n) {
    if (A[i].length > 0 && A[i].length <= 2) {
      let j = i;
      let s = '';
      let count = 0;
      while (j < n) {
        if (A[j].length > 0 && A[j].length <= 2) { s += A[j]; count++; j++; continue; }
        if (A[j] === '' && RE_PUNCT_ONLY.test(tokens[j]) && !RE_EMOJI.test(tokens[j])) { j++; continue; }
        break;
      }
      if (count >= 3) {
        const c = s.replace(/(.)\1+/gu, '$1');
        if (matchWord(list, c)) {
          for (let k = i; k < j; k++) hit[k] = true;
          any = true;
        }
      }
      i = Math.max(j, i + 1);
    } else i++;
  }
  // Frases de varias palabras
  for (const words of list.phrases) {
    const k = words.length;
    for (let s = 0; s + k <= n; s++) {
      let ok = true;
      for (let w = 0; w < k; w++) {
        const a = A[s + w], b = B[s + w], target = words[w];
        if (a !== target && b !== target && a !== target + 's' && b !== target + 's') { ok = false; break; }
      }
      if (ok) {
        for (let w = 0; w < k; w++) hit[s + w] = true;
        any = true;
      }
    }
  }
  return { hit, any };
}

const TLDS = 'com|net|org|info|biz|io|co|me|tv|gg|ly|app|link|site|online|live|club|shop|store|xyz|top|vip|lat|es|mx|do|ar|cl|pe|ve|uy|py|bo|ec|gt|hn|ni|sv|cr|pa|cu|pr|us|uk|ca|br|de|fr|it|ru|to|bio|tk|ml|ga|cf|gq|page|blog|web|fun|lol|tube|chat|social|ee';
const RE_URL1 = /(?:https?:\/\/|hxxps?:|www\s?\.)/i;
const RE_URL2 = new RegExp('[a-z0-9-]{2,}\\s?(?:\\.|,|\\(\\.\\)|\\[\\.\\]|\\(dot\\)|\\[dot\\])\\s?(?:' + TLDS + ')(?![a-z])', 'i');
const RE_URL3 = /(?:^|[^a-z])(?:punto|dot)\s?(?:com|net|org|co)(?![a-z])/i;
const RE_MENTION = /(?:^|[^\p{L}\p{N}_])@\s?[\p{L}\p{N}_.]{2,}/u;
const RE_PHONE = /(?:\+?\d[\s().\-/]{0,3}){7,}/;

class Moderation {
  constructor(config, badwordLines) {
    this.setConfig(config);
    this.reload(badwordLines);
  }

  setConfig(config) {
    this.cfg = config;
    this.m = config.moderation;
    const pp = config.people || config.passengers; this.maxChars = pp.bubbleMaxChars;
    this.nameMax = pp.nameMaxChars;
    this.platforms = compileList(this.m.platforms || [], { autoSubMinLen: 6 });
    this.commands = [];
    const cmds = config.commands || {};
    for (const key of Object.keys(cmds)) {
      if (key.startsWith('_') || !Array.isArray(cmds[key])) continue;
      const phrases = cmds[key]
        .map((p) => String(p).split(/\s+/).map((w) => skel(w, false)).filter(Boolean))
        .filter((a) => a.length);
      this.commands.push({ key, phrases });
    }
  }

  reload(badwordLines) {
    this.badwordLines = badwordLines || [];
    this.bad = compileList(this.badwordLines);
  }

  /** Tapa groserías con ***. Devuelve { text, hits } */
  maskBadwords(clean) {
    const tokens = clean.split(' ').filter((t) => t.length);
    if (!tokens.length) return { text: clean, hits: 0 };
    const { hit, any } = scanTokens(this.bad, tokens);
    if (!any) return { text: clean, hits: 0 };
    const out = [];
    let hits = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (hit[i]) {
        hits++;
        if (out[out.length - 1] !== '***') out.push('***');
      } else out.push(tokens[i]);
    }
    return { text: out.join(' '), hits };
  }

  /** Links, menciones, teléfonos y otras plataformas. Devuelve lista de razones. */
  linkCheck(clean) {
    const reasons = [];
    const low = clean.toLowerCase();
    if (this.m.blockLinks && (RE_URL1.test(low) || RE_URL2.test(low) || RE_URL3.test(low))) reasons.push('link');
    if (this.m.blockMentions && RE_MENTION.test(clean)) reasons.push('mención');
    if (this.m.blockPhones && RE_PHONE.test(clean)) reasons.push('teléfono');
    if (this.m.blockPlatforms) {
      const tokens = clean.split(/[\s.,;:!?¡¿/\\_\-]+/).filter(Boolean);
      if (tokens.length && scanTokens(this.platforms, tokens).any) reasons.push('otra plataforma');
    }
    return reasons;
  }

  /**
   * Revisa un comentario.
   * Devuelve { clean, text, blocked, masked, reasons }
   *  - clean: texto limpio sin tapar (para detectar comandos)
   *  - text: lo que se puede mostrar (ya cortado a 60 letras)
   */
  checkMessage(raw) {
    const clean = cleanText(raw, { maxEmojis: this.m.maxEmojis });
    const res = { clean, text: '', blocked: false, masked: false, reasons: [] };
    if (!clean) {
      res.blocked = true;
      res.reasons.push('vacío');
      return res;
    }
    const lr = this.linkCheck(clean);
    if (lr.length) {
      res.blocked = true;
      res.reasons.push(...lr);
    }
    const bw = this.maskBadwords(clean);
    if (bw.hits) {
      res.reasons.push('grosería');
      if (this.m.badwordsMode === 'hide') res.blocked = true;
      else {
        res.masked = true;
        if (!/[\p{L}\p{N}]/u.test(bw.text.replace(/\*\*\*/g, ''))) res.blocked = true;
      }
    }
    if (!res.blocked) res.text = truncate(bw.text, this.maxChars);
    return res;
  }

  isOffensive(s) {
    if (!s) return false;
    return this.maskBadwords(s).hits > 0 || this.linkCheck(s).length > 0;
  }

  /** Nombre seguro y corto para mostrar. */
  cleanName(nickname, username, userId) {
    let n = cleanText(nickname, { maxEmojis: 1 }).replace(/[@#]/g, '').trim();
    if (!n || this.isOffensive(n)) {
      const u = cleanText(username, { maxEmojis: 0 }).replace(/[@#]/g, '').trim();
      n = u && !this.isOffensive(u) ? u : '';
    }
    if (!n || !/[\p{L}\p{N}]/u.test(n)) n = 'Pasajero ' + (100 + (hashStr(String(userId || username || nickname || 'x')) % 900));
    return truncate(n, this.nameMax);
  }

  cleanGiftName(name) {
    const n = cleanText(name, { maxEmojis: 0 });
    if (!n || this.isOffensive(n)) return 'regalo';
    return truncate(n, 24);
  }

  /** Texto escrito por el host (anuncios): solo limpieza y largo. */
  cleanHostText(s, max) {
    return truncate(cleanText(s, { maxEmojis: 4 }), max || 120);
  }

  /** Detecta comandos. Devuelve { list: ['pita', ...], pure: bool } */
  detectCommands(clean) {
    const words = String(clean || '').split(/[\s.,;:!?¡¿]+/).map((w) => skel(w, false)).filter(Boolean);
    const list = [];
    let longest = 0;
    if (!words.length) return { list, pure: false };
    for (const c of this.commands) {
      for (const ph of c.phrases) {
        if (containsSeq(words, ph)) {
          list.push(c.key);
          longest = Math.max(longest, ph.length);
          break;
        }
      }
    }
    return { list, pure: list.length > 0 && words.length <= longest + 1 };
  }
}

function containsSeq(words, ph) {
  const k = ph.length;
  for (let s = 0; s + k <= words.length; s++) {
    let ok = true;
    for (let w = 0; w < k; w++) {
      if (words[s + w] !== ph[w]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

module.exports = { Moderation, cleanText, skel, truncate, graphemes, compileList, scanTokens };
