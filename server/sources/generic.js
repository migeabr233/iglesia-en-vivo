'use strict';
/**
 * ENTRADA GENÉRICA POR WEBSOCKET (opcional)
 * Para conectar en el futuro otra herramienta de eventos sin reescribir el juego.
 *
 * Conéctate a  ws://127.0.0.1:PUERTO/ingest   (o /ingest?token=CLAVE si pusiste token)
 * y manda JSON con el formato interno, uno o un arreglo:
 *   {"type":"comment","userId":"123","username":"fulano","nickname":"Fulano","text":"klk"}
 *   {"type":"like","userId":"123","nickname":"Fulano","likeCount":15}
 *   {"type":"gift","userId":"123","nickname":"Fulano","giftName":"Rose","giftCoins":1,"repeatCount":5}
 *   {"type":"follow"|"share"|"join","userId":"123","nickname":"Fulano"}
 *   {"type":"viewers","viewerCount":87}
 * Los regalos deben llegar YA sumados (al terminar la racha).
 */

const TYPES = new Set(['comment', 'like', 'gift', 'follow', 'share', 'join', 'viewers']);

function str(v, max) { return v == null ? '' : String(v).slice(0, max || 200); }
function num(v, def) { const n = Number(v); return Number.isFinite(n) ? n : def; }

/** Valida y normaliza un evento externo. Devuelve null si no sirve. */
function normalizeExternal(o) {
  if (!o || typeof o !== 'object') return null;
  const type = str(o.type, 20).toLowerCase();
  if (!TYPES.has(type)) return null;
  if (type === 'viewers') return { type, viewerCount: Math.max(0, num(o.viewerCount, 0)), timestamp: Date.now(), source: 'generic' };
  const userId = str(o.userId || o.username || o.uniqueId, 80);
  if (!userId) return null;
  return {
    type,
    userId,
    username: str(o.username || o.uniqueId, 80),
    nickname: str(o.nickname || o.username || userId, 80),
    text: str(o.text || o.comment, 500),
    likeCount: Math.max(1, Math.min(500, num(o.likeCount, 1))),
    giftName: str(o.giftName, 60),
    giftCoins: Math.max(0, num(o.giftCoins, 0)),
    repeatCount: Math.max(1, Math.min(100000, num(o.repeatCount, 1))),
    timestamp: Date.now(),
    source: 'generic'
  };
}

/** Procesa un mensaje de texto recibido por /ingest. */
function handleIngestMessage(raw, onEvent) {
  let data;
  try {
    data = JSON.parse(String(raw));
  } catch (e) {
    return { ok: false, error: 'JSON inválido' };
  }
  const list = Array.isArray(data) ? data.slice(0, 200) : [data];
  let accepted = 0;
  for (const o of list) {
    const ev = normalizeExternal(o);
    if (ev) { onEvent(ev); accepted++; }
  }
  return { ok: true, accepted };
}

module.exports = { normalizeExternal, handleIngestMessage };
