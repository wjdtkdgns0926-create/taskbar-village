'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const config = require('../src/config');
const { createBattle } = require('../src/battle');

function setup() {
  const fills = [], labels = [], saves = [], finalSaves = [];
  const handlers = {};
  const waiting = new Map();
  let nextFrame = 1;
  const canvas = {
    getContext: () => ({
      clearRect: () => { fills.length = 0; labels.length = 0; },
      fillRect: (...args) => fills.push(args),
      fillText: (text) => labels.push(text),
      measureText: (text) => ({ width: text.length * 8 }),
      strokeRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
    })
  };
  const document = { hidden: false, getElementById: () => canvas, addEventListener() {} };
  const window = { innerWidth: 1000, innerHeight: 300, devicePixelRatio: 1.5, addEventListener() {}, village: {
    onSpawn: (callback) => { handlers.spawn = callback; },
    onClear: (callback) => { handlers.clear = callback; },
    onPause: (callback) => { handlers.pause = callback; },
    onResume: (callback) => { handlers.resume = callback; },
    onRestore: (callback) => { handlers.restore = callback; },
    onSaveRequest: (callback) => { handlers.saveRequest = callback; },
    save: (state) => saves.push(state), saveFinal: (state) => finalSaves.push(state)
  } };
  let battle;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/renderer/renderer.js'), 'utf8'), {
    villageConfig: config,
    createVillageBattle: (c, w) => (battle = createBattle(c, w, () => 0.5)),
    document, window,
    requestAnimationFrame: (callback) => { const id = nextFrame++; waiting.set(id, callback); return id; },
    cancelAnimationFrame: (id) => waiting.delete(id)
  });
  handlers.resume();
  return { fills, labels, canvas, handlers, waiting, battle, saves, finalSaves, tick(now) {
    const first = waiting.entries().next().value;
    if (first) { waiting.delete(first[0]); first[1](now); }
  } };
}

test('DPI canvas, ground and feet align at the bottom edge', () => {
  const scene = setup();
  assert.equal(scene.canvas.width, 1500);
  assert.equal(scene.canvas.height, 450);
  assert.deepEqual(scene.fills.slice(0, 2), [[0, 298, 1000, 2], [0, 299, 1000, 1]]);
  assert.equal(scene.fills.filter(([x, y, w, h]) => w === 7 && h === 13 && y + h === 300).length, 6);
});

test('blank spawn draws the random letter, then corpse and collected material', () => {
  const scene = setup();
  scene.handlers.spawn();
  scene.tick(0);
  scene.tick(34);
  assert.ok(scene.labels.includes(scene.battle.monsters[0].glyph));
  let visibleCorpse = false;
  for (let t = 68; t <= 18000; t += 34) {
    scene.tick(t);
    if (scene.battle.corpses.length) visibleCorpse ||= scene.fills.some(([x, y, w, h]) => w === 30 && h === 5 && y + h === 300);
  }
  assert.equal(scene.battle.monsters.length, 0);
  assert.ok(visibleCorpse);
  assert.equal(scene.battle.town.materials, 1);
  assert.equal(scene.battle.corpses.length, 0);
  assert.equal(scene.waiting.size, 0);
});

test('restore loads houses and residents; final save sends only four town fields', () => {
  const scene = setup();
  const saved = { houses: 3, materials: 28, health: 340, deaths: 2 };
  scene.handlers.restore(saved);
  assert.equal(scene.battle.residents.length, 6);
  assert.equal(scene.battle.level(), 1);
  scene.handlers.saveRequest();
  assert.deepEqual(scene.finalSaves[0], saved);
  scene.handlers.clear();
  assert.deepEqual(scene.saves.at(-1), { houses: 0, materials: 0, health: 300, deaths: 0 });
});

test('pause freezes the battle, ignores further signals and resumes without clearing state', () => {
  const scene = setup();
  scene.handlers.spawn();
  scene.tick(0);
  scene.tick(34);
  const elapsed = scene.battle.monsters[0].fall;
  scene.handlers.pause();
  scene.handlers.spawn();
  scene.tick(5000);
  assert.equal(scene.battle.monsters.length, 1);
  assert.equal(scene.battle.monsters[0].fall, elapsed);
  assert.equal(scene.waiting.size, 0);
  scene.handlers.resume();
  scene.tick(5100);
  scene.tick(5134);
  assert.ok(scene.battle.monsters[0].fall > elapsed);
  scene.handlers.clear();
  assert.equal(scene.waiting.size, 0);
  assert.equal(scene.battle.monsters.length, 0);
  assert.equal(scene.battle.residents.length, 3);
});
