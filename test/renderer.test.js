'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const config = require('../src/config');

function setup() {
  const fills = [];
  const handlers = {};
  const waiting = new Map();
  let nextFrame = 1;
  const canvas = {
    getContext: () => ({
      clearRect: () => { fills.length = 0; },
      fillRect: (...args) => fills.push(args),
      strokeRect() {}, setTransform() {}
    })
  };
  const document = { hidden: false, getElementById: () => canvas, addEventListener() {} };
  const window = { innerWidth: 1000, innerHeight: 300, devicePixelRatio: 1.5, addEventListener() {}, village: {
    onSpawn: (callback) => { handlers.spawn = callback; },
    onClear: (callback) => { handlers.clear = callback; }
  } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/renderer/renderer.js'), 'utf8'), {
    villageConfig: config, document, window,
    requestAnimationFrame: (callback) => { const id = nextFrame++; waiting.set(id, callback); return id; },
    cancelAnimationFrame: (id) => waiting.delete(id)
  });
  return { fills, canvas, handlers, waiting, tick(now) {
    const first = waiting.entries().next().value;
    if (first) { waiting.delete(first[0]); first[1](now); }
  } };
}

test('canvas scales for DPI while the floor stays at its bottom edge', () => {
  const scene = setup();
  assert.equal(scene.canvas.width, 1500);
  assert.equal(scene.canvas.height, 450);
  assert.deepEqual(scene.fills.slice(0, 2), [[0, 298, 1000, 2], [0, 299, 1000, 1]]);
});

test('blank spawn signals produce at most 60 falling blocks and clearing stops animation', () => {
  const scene = setup();
  for (let i = 0; i < 100; i++) scene.handlers.spawn();
  scene.tick(0);
  scene.tick(34);
  assert.equal(scene.fills.length, 2 + config.maxBlocks);
  for (let t = 74; t <= 2100; t += 40) scene.tick(t);
  // Once the blocks have landed, the bottom of each block is the floor.
  assert.equal(scene.fills[2][1] + scene.fills[2][3], 300);
  scene.handlers.clear();
  assert.equal(scene.waiting.size, 0);
  assert.equal(scene.fills.length, 2);
});

test('idle scene stops scheduling animation after the blocks disappear', () => {
  const scene = setup();
  scene.handlers.spawn();
  for (let t = 0; t < 3400; t += 34) scene.tick(t);
  assert.equal(scene.waiting.size, 0);
  assert.equal(scene.fills.length, 2);
});
