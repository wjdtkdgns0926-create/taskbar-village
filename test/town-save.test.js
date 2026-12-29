'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../src/config');
const { freshTown } = require('../src/town-state');
const { createTownSave } = require('../src/town-save');

test('atomic save reloads only the four town fields, preserves valid save on invalid write, recovers from corrupt JSON', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskbar-village-test-'));
  const store = createTownSave(dir);
  t.after(() => {
    for (const file of ['village.json', 'village.json.tmp']) {
      const target = path.join(dir, file);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    fs.rmdirSync(dir);
  });
  assert.deepEqual(store.load(), freshTown(config));
  const state = { houses: 4, materials: 47, health: 335.5, deaths: 2 };
  assert.equal(store.write({ ...state, unrelated: 'not saved' }), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(store.file, 'utf8')), state);
  assert.equal(fs.existsSync(path.join(dir, 'village.json.tmp')), false);
  assert.deepEqual(createTownSave(dir).load(), state);
  assert.equal(store.write({ ...state, houses: 99 }), false);
  assert.deepEqual(store.load(), state);
  assert.equal(store.write({ ...state, materials: 48 }), true);
  assert.equal(store.load().materials, 48);
  fs.writeFileSync(store.file, '{broken');
  assert.deepEqual(store.load(), freshTown(config));
});
