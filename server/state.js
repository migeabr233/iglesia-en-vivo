'use strict';
/**
 * Guardado y carga del estado en data/state.json (km, pasajeros, fila, ranking…)
 * y de la lista negra en data/blacklist.json.
 * Escritura atómica (archivo temporal + renombrar) para no dañar el archivo
 * si se va la luz a mitad de guardado.
 */
const fs = require('fs');
const path = require('path');

class StateStore {
  constructor(dataDir, log) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'state.json');
    this.blFile = path.join(dataDir, 'blacklist.json');
    this.log = log || console;
  }

  _read(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      const bad = file.replace(/\.json$/, `.danado-${Date.now()}.json`);
      try { fs.renameSync(file, bad); } catch (_) { /* nada */ }
      this.log.warn(`${path.basename(file)} estaba dañado; lo guardé como ${path.basename(bad)} y empiezo limpio.`);
      return fallback;
    }
  }

  _write(file, obj) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 1));
      fs.renameSync(tmp, file);
      return true;
    } catch (e) {
      this.log.error(`No pude guardar ${path.basename(file)}: ${e.message}`);
      return false;
    }
  }

  load() { return this._read(this.file, {}); }
  save(obj) { return this._write(this.file, obj); }

  loadBlacklist() {
    const d = this._read(this.blFile, { users: [] });
    return Array.isArray(d.users) ? d.users : [];
  }

  saveBlacklist(users) {
    return this._write(this.blFile, {
      _ayuda: 'Usuarios bloqueados desde el panel. Puedes borrar entradas a mano con el servidor apagado.',
      users
    });
  }
}

module.exports = { StateStore };
