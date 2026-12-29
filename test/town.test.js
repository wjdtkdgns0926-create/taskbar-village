'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { createBattle } = require('../src/battle');
const { freshTown, normalizeTown } = require('../src/town-state');

function advance(battle, seconds) { for (let i = 0; i < Math.ceil(seconds * 30); i++) battle.step(1 / 30); }

test('builders travel, spend once, and resume unfinished construction on the same lot', () => {
  const b=createBattle(config,1000,()=>0.98);
  b.restore({houses:0,materials:180,health:290,deaths:0});
  b.step(0.1);
  assert.equal(b.town.houses,0);
  assert.equal(b.town.materials,120);
  assert.equal(b.sites[1].work,'build');
  assert.equal(b.siteX(b.sites[1].id),b.houseX(0));
  assert.equal(b.sites[1].progress,0);
  advance(b,3);
  assert.ok(b.sites[1].progress>0 && b.sites[1].progress<1);
  const saved=b.snapshot();
  b.restore(saved);
  assert.deepEqual(b.snapshot(),saved);
  advance(b,30);
  assert.equal(b.town.houses,2);
  assert.equal(b.town.materials,0);
  assert.equal(b.residents.length,5);
  assert.equal(b.nextCost(),180);
});

test('ten threats block breaking ground',()=>{
  const b=createBattle(config,1000);
  b.town.materials=60;
  for(let i=0;i<10;i++) b.spawn();
  b.step(0.1);
  assert.equal(b.sites.length,1);
  b.monsters.pop();
  b.step(0.1);
  assert.equal(b.sites[1].work,'build');
  assert.equal(b.town.houses,0);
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

test('monsters split across nearby buildings, damage only in reach and retarget after collapse',()=>{
  const b=createBattle(config,1600,()=>0.5);
  b.restore({houses:6,materials:0,health:420,deaths:0});
  b.residents.length=0; // Isolate siege behavior without a defender intercepting.
  const x=b.houseX(1);
  for(let i=0;i<6;i++) Object.assign(b.spawn(),{x,fall:2});
  b.step(0.1);
  assert.ok(new Set(b.monsters.map(m=>m.target)).size>=4);
  assert.equal(b.sites[0].hp,300);
  assert.equal(b.sites[2].hp,45);
  advance(b,0.3);
  assert.ok(b.sites[2].hp<45);
  const attacker=b.monsters.find(m=>m.target===b.sites[2].id);
  b.sites[2].hp=0.001;
  advance(b,1.1);
  assert.equal(b.sites[2].hp,0);
  assert.notEqual(attacker.target,b.sites[2].id);
  assert.equal(b.phase,'alive');
});

test('intact buildings heal after ten quiet seconds',()=>{
  const b=createBattle(config,1000);
  b.sites[0].hp=280;
  advance(b,9);
  assert.equal(b.sites[0].hp,280);
  advance(b,2);
  assert.ok(Math.abs(b.sites[0].hp-282)<0.001);
  advance(b,12);
  assert.equal(b.sites[0].hp,300);
});

test('destroyed hall alone does not end play, total collapse retains every plot through clearing and rebuilding',()=>{
  const b=createBattle(config,1000);
  b.restore({houses:2,materials:30,health:340,deaths:4,layoutSeed:42});
  b.residents.length=0;
  const xs=b.sites.map(s=>b.siteX(s.id));
  for(const site of b.sites) {
    site.hp=0.001;
    Object.assign(b.spawn(),{x:b.siteX(site.id),target:site.id,fall:2});
    advance(b,0.36);
    if(site.id===0) assert.equal(b.phase,'alive');
  }
  assert.equal(b.phase,'ruin');
  assert.equal(b.town.deaths,5);
  assert.equal(b.residents.length,0);
  assert.equal(b.spawn(),null);
  b.restore(b.snapshot());
  advance(b,config.ruinSeconds+1);
  assert.equal(b.phase,'rebuilding');
  assert.equal(b.sites[0].work,'clear');
  advance(b,2);
  assert.equal(b.sites[0].work,'build');
  b.restore(b.snapshot());
  advance(b,45);
  assert.equal(b.phase,'alive');
  assert.equal(b.town.deaths,5);
  assert.deepEqual(b.sites.map(s=>b.siteX(s.id)),xs);
  assert.equal(b.town.houses,2);
  assert.equal(b.residents.length,5);
});

test('sixth home is tiled and previous straw roofs require a separate upgrade event',()=>{
  const b=createBattle(config,1000);
  b.restore({houses:5,materials:360,health:400,deaths:0});
  b.step(0.1);
  assert.equal(b.sites.at(-1).kind,'tile');
  assert.equal(b.sites.at(-1).hp,0);
  let sawUpgrade=false;
  for(let i=0;i<900;i++) {
    b.step(0.1);
    if(b.sites.some(s=>s.work==='upgrade' && s.progress>0 && s.kind==='straw')) sawUpgrade=true;
  }
  assert.ok(sawUpgrade);
  assert.equal(b.sites.filter(s=>s.kind==='tile').length,6);
  assert.equal(b.town.materials,0);
});

test('practice input renders a committed character without including it in saves',()=>{
  const b=createBattle(config,1000);
  const original=b.snapshot();
  assert.equal(b.spawn('별').glyph,'별');
  assert.deepEqual(b.snapshot(),original);
});

test('save normalization rejects invalid data and removes unrelated fields', () => {
  assert.equal(normalizeTown(config, { houses: 13, materials: 0, health: 300, deaths: 0 }), null);
  assert.equal(normalizeTown(config, { houses: 0, materials: -1, health: 300, deaths: 0 }), null);
  assert.deepEqual(normalizeTown(config, { ...freshTown(config), unrelated: 'not saved' }), freshTown(config));
});
