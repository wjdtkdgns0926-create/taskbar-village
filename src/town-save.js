'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { freshTown, normalizeTown } = require('./town-state');

function createTownSave(directory) {
  const file = path.join(directory, 'village.json');
  const temp = path.join(directory, 'village.json.tmp');
  function load() {
    try { return normalizeTown(config, JSON.parse(fs.readFileSync(file, 'utf8'))) || freshTown(config); }
    catch { return freshTown(config); }
  }
  function write(value) {
    const town = normalizeTown(config, value);
    if (!town) return false;
    try {
      fs.mkdirSync(directory, { recursive: true });
      const fd = fs.openSync(temp, 'w');
      try { fs.writeFileSync(fd, JSON.stringify(town), 'utf8'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      fs.renameSync(temp, file);
      return true;
    } catch { return false; }
  }
  return { load, write, file };
}
module.exports = { createTownSave };
