/* Medidas de la escena 1080x1920 (vertical 9:16) — Iglesia en Vivo. */
(function () {
  'use strict';
  const GG = (window.GG = window.GG || {});

  GG.L = {
    W: 1080,
    H: 1920,
    TOP: { y: 0, h: 150 },
    STAGE: { x: 40, y: 168, w: 1000, h: 380 },
    GLASS: { x: 390, y: 178, w: 300, h: 150 },
    BUB: { x: 44, y: 566, w: 992, h: 210, rows: 2, cols: 2, gap: 12 },
    TOAST_Y: 800,
    ROWS_TOP: 830,
    ROWS_BOTTOM: 1580,
    BOTTOM: { y: 1660, h: 260 },
    DOOR: { x: 540, y: 1900 },
    safe: { top: 0, left: 40, right: 60, bottom: 0, bottomRightWidth: 360, bottomRightHeight: 420 }
  };

  /** Ajusta márgenes desde config. */
  GG.applySafe = function (safe) {
    if (!safe) return;
    Object.assign(GG.L.safe, safe);
  };
})();
