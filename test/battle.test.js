'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { createBattle } = require('../src/battle');

function advance(battle, seconds) {
  for (let i = 0; i < Math.ceil(seconds * 30); i++) battle.step(1 / 30);
}

test('three residents are initialized on the ground and spawn has random glyph independent of input', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  assert.equal(battle.residents.length, 3);
  assert.equal(battle.isBusy(), false);
  const monster = battle.spawn('ignored input');
  assert.equal(monster.glyph, config.glyphs[Math.floor(config.glyphs.length / 2)]);
  assert.equal(monster.hp, 3);
  assert.equal(monster.fall, 0);
});

test('falling monster is not damaged before touching the ground', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  const monster = battle.spawn();
  advance(battle, 1.9);
  assert.ok(monster.fall < config.fallSeconds);
  assert.equal(monster.hp, 3);
  assert.equal(battle.corpses.length, 0);
});

test('residents chase a distant monster, collect its corpse and return home', () => {
  const battle = createBattle(config, 1000, () => 0.12);
  const homes = battle.residents.map((resident) => resident.x);
  battle.spawn();
  advance(battle, 2.5);
  assert.ok(battle.residents.some((resident, i) => resident.x < homes[i]));
  advance(battle, 20);
  assert.equal(battle.monsters.length, 0);
  assert.equal(battle.corpses.length, 0);
  assert.equal(battle.town.materials, 1);
  assert.deepEqual(battle.residents.map((resident) => resident.x), homes);
  assert.equal(battle.isBusy(), false);
});

test('the 60 monster limit transfers excess spawn health instead of dropping it', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  for (let i = 0; i < 150; i++) battle.spawn();
  assert.equal(battle.monsters.length, config.maxMonsters);
  assert.equal(battle.monsters.reduce((sum, monster) => sum + monster.hp, 0), 150 * config.monsterBaseHealth);
  assert.ok(battle.monsters.every((monster) => monster.hp === monster.maxHp));
});

test('corpse limit merges excess remains without losing materials; reset restores residents', () => {
  const battle = createBattle({ ...config, maxCorpses: 4 }, 100, () => 0.5);
  for (let i = 0; i < 8; i++) battle.spawn();
  advance(battle, 20);
  assert.equal(battle.monsters.length, 0);
  assert.equal(battle.corpses.length, 0);
  assert.equal(battle.town.materials, 8);
  battle.spawn();
  battle.reset();
  assert.equal(battle.monsters.length, 0);
  assert.equal(battle.corpses.length, 0);
  assert.equal(battle.residents.length, 3);
  assert.equal(battle.isBusy(), false);
});

test('resizing keeps actors on-screen without deleting combat state', () => {
  const battle = createBattle(config, 1920, () => 0.99);
  battle.spawn();
  battle.resize(800);
  assert.equal(battle.monsters.length, 1);
  assert.ok(battle.monsters[0].x <= 800 - config.monsterSize / 2);
  assert.ok(battle.residents.every((resident) => resident.x >= 0 && resident.x <= 800));
});
