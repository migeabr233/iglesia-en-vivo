'use strict';
/** Utilidades pequeñas compartidas por el servidor. */

function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function pick(arr) { return arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/** Escoge n elementos distintos al azar. */
function sample(arr, n) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a.slice(0, n);
}

/** Reemplaza {clave} por valores. */
function fill(tpl, vars) {
  return String(tpl == null ? '' : tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
}

/** Hash FNV-1a de 32 bits (estable). */
function hashStr(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Escoge con pesos: { a: 2, b: 1 } */
function weighted(weights, exclude) {
  const entries = Object.entries(weights).filter(([k, w]) => w > 0 && !(exclude && exclude.has(k)));
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (!total) return null;
  let r = Math.random() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

function timeStamp() {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function makeLogger(prefix) {
  return {
    info: (...a) => console.log(`[${timeStamp()}] [${prefix}]`, ...a),
    warn: (...a) => console.warn(`[${timeStamp()}] [${prefix}] AVISO:`, ...a),
    error: (...a) => console.error(`[${timeStamp()}] [${prefix}] ERROR:`, ...a)
  };
}

module.exports = { rand, randInt, pick, clamp, sample, fill, hashStr, todayKey, weighted, makeLogger };
