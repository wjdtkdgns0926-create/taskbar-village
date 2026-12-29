'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../src/config');
const { freshTown } = require('../src/town-state');
const { createTownSave } = require('../src/town-save');

test('atomic save reloads old and new formats, strips unknown fields and rejects invalid writes', (t) => {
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
  const battle = require('../src/battle').createBattle(config,1440);
  battle.restore({...state, layoutSeed:154});
  battle.sites[1].hp=0;
  battle.sites[1].work='clear';
  battle.sites[1].progress=0.35;
  const version2=battle.snapshot();
  assert.ok(store.write({...version2, extra:'ignored', sites:version2.sites.map(s=>({...s, unrelated:'ignored'}))}));
  assert.deepEqual(store.load(),version2);
  assert.equal(store.write({...version2,sites:[...version2.sites,version2.sites[0]]}),false);
  assert.deepEqual(store.load(),version2);
  fs.writeFileSync(store.file, '{broken');
  assert.deepEqual(store.load(), freshTown(config));
});
