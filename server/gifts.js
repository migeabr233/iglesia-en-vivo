'use strict';
/**
 * Regalos: SOLO efectos cosméticos y de agradecimiento.
 * Nunca premios, nunca azar, nunca ventaja en el juego.
 */

const ORDER = { pequeno: 1, mediano: 2, grande: 3 };
const ALIASES = {
  pequeno: 'pequeno', 'pequeño': 'pequeno', small: 'pequeno', chico: 'pequeno',
  mediano: 'mediano', medium: 'mediano',
  grande: 'grande', large: 'grande', big: 'grande'
};

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
}

function normTier(t) {
  return ALIASES[norm(t)] || null;
}

/** Decide el nivel del regalo según config.gifts. */
function tierFor(giftsCfg, giftName, coinsEach, repeatCount) {
  const coins = Math.max(0, Number(coinsEach) || 0);
  const rep = Math.max(1, Number(repeatCount) || 1);
  const total = giftsCfg.useComboTotal ? coins * rep : coins;

  let byCoins = null;
  for (const r of giftsCfg.byCoins || []) {
    const min = Number(r.min) || 0;
    const max = r.max == null ? Infinity : Number(r.max);
    if (total >= min && total <= max) byCoins = normTier(r.tier);
  }

  let byName = null;
  const n = norm(giftName);
  for (const [k, v] of Object.entries(giftsCfg.byName || {})) {
    if (k.startsWith('_')) continue;
    if (norm(k) === n) { byName = normTier(v); break; }
  }

  if (byName && byCoins) return ORDER[byCoins] > ORDER[byName] ? byCoins : byName;
  return byName || byCoins || 'pequeno';
}

module.exports = { tierFor, ORDER };
