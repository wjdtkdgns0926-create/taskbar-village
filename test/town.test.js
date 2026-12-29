'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { createBattle } = require('../src/battle');
const { freshTown, normalizeTown } = require('../src/town-state');

function advance(battle, seconds) { for (let i = 0; i < Math.ceil(seconds * 30); i++) battle.step(1 / 30); }

test('house construction spends the ascending cost, adds a resident and increases max health', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  battle.restore({ houses: 0, materials: 180, health: 290, deaths: 0 });
  battle.step(1 / 30);
  assert.equal(battle.town.houses, 1);
  assert.equal(battle.town.materials, 120);
  assert.equal(battle.residents.length, 4);
  assert.equal(battle.maxHealth(), 320);
  assert.equal(battle.town.health, 310);
  battle.step(1 / 30);
  assert.equal(battle.town.houses, 2);
  assert.equal(battle.town.materials, 0);
  assert.equal(battle.nextCost(), 180);
});

test('building is blocked with ten monsters, then permitted when fewer remain', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  battle.restore({ houses: 0, materials: 60, health: 300, deaths: 0 });
  for (let i = 0; i < 10; i++) battle.spawn();
  battle.step(0.1);
  assert.equal(battle.town.houses, 0);
  battle.monsters.pop();
  battle.step(0.1);
  assert.equal(battle.town.houses, 1);
});

test('level increases every three houses and new enemy health scales with the level', () => {
  const battle = createBattle(config, 1000);
  for (const [houses, level] of [[0, 0], [2, 0], [3, 1], [6, 2], [9, 3], [12, 4]]) {
    battle.restore({ houses, materials: 100000, health: 300, deaths: 1 });
    assert.equal(battle.level(), level);
    assert.equal(battle.spawn().hp, 3 + 2 * level);
    assert.equal(battle.residents.length, 3 + houses);
  }
  advance(battle, 5);
  assert.equal(battle.town.houses, 12);
  assert.equal(battle.nextCost(), null);
  assert.equal(battle.town.materials >= 100000, true);
});

test('grounded monsters damage village; recovery begins only after ten peaceful seconds', () => {
  const battle = createBattle(config, 1000, () => 0.01);
  battle.spawn();
  advance(battle, 1.8);
  assert.equal(battle.town.health, 300);
  advance(battle, 1);
  assert.ok(battle.town.health < 300);
  battle.restore({ houses: 0, materials: 0, health: 280, deaths: 0 });
  advance(battle, 9);
  assert.equal(battle.town.health, 280);
  advance(battle, 2);
  assert.ok(Math.abs(battle.town.health - 282) < 0.001);
  advance(battle, 20);
  assert.equal(battle.town.health, 300);
});

test('destruction counts once, clears the town, reveals a survivor and rebuilds with three residents', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  battle.restore({ houses: 2, materials: 24, health: 0.001, deaths: 4 });
  const monster = battle.spawn(); monster.fall = config.fallSeconds;
  battle.step(0.1);
  assert.equal(battle.phase, 'ruin');
  assert.deepEqual(battle.snapshot(), { houses: 0, materials: 0, health: 0, deaths: 5 });
  assert.equal(battle.residents.length, 0);
  assert.equal(battle.spawn(), null);
  advance(battle, config.ruinSeconds);
  assert.equal(battle.phase, 'rebuilding');
  assert.equal(battle.residents.length, 1);
  advance(battle, config.rebuildSeconds);
  assert.equal(battle.phase, 'alive');
  assert.equal(battle.residents.length, 3);
  assert.deepEqual(battle.snapshot(), freshTown(config, 5));
});

test('restoring a destroyed town resumes rebuild without counting another destruction', () => {
  const battle = createBattle(config, 1000);
  battle.restore({ houses: 0, materials: 0, health: 0, deaths: 8 });
  advance(battle, config.ruinSeconds + config.rebuildSeconds + 1);
  assert.deepEqual(battle.snapshot(), freshTown(config, 8));
});

test('save normalization rejects invalid data and removes unrelated fields', () => {
  assert.equal(normalizeTown(config, { houses: 13, materials: 0, health: 300, deaths: 0 }), null);
  assert.equal(normalizeTown(config, { houses: 0, materials: -1, health: 300, deaths: 0 }), null);
  assert.deepEqual(normalizeTown(config, { ...freshTown(config), unrelated: 'not saved' }), freshTown(config));
});
