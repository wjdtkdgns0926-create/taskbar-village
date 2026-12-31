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

test('unopposed attacks land once per swing even at different frame rates', () => {
  for(const fps of [4,15,30,60]){
    const b=createBattle(config,1600);
    b.residents.length=0;
    const m=Object.assign(b.spawn(),{x:b.center()+config.siegeRange,fall:config.fallSeconds});
    const hall=b.sites[0];
    const hp=hall.hp;
    for(let i=1;i<=fps*3;i++){
      b.step(1/fps);
      const hits=Math.floor((i/fps+config.attackCycle-config.monsterHitAt)/config.attackCycle+1e-8);
      assert.ok(Math.abs(hall.hp-(hp-hits*config.monsterDamagePerSecond*config.attackCycle))<1e-7);
      assert.equal(m.direction,-1);
    }
  }
});

test('intercepting a siege cancels the pending blow, then the monster and resident trade hits', () => {
  const b=createBattle(config,1600);
  const r=b.residents[0];
  b.residents.length=1;
  const x=b.center()+config.siegeRange;
  r.x=x+160;
  const m=Object.assign(b.spawn(),{x,fall:config.fallSeconds,hp:6,maxHp:6});
  const before=b.snapshot();
  advance(b,0.3);
  assert.equal(m.direction,-1);
  assert.equal(m.rival,null);
  r.x=x+config.attackRange;
  advance(b,0.1);
  assert.equal(m.rival,r.id);
  assert.equal(m.direction,1);
  assert.equal(r.direction,-1);
  assert.equal(r.attacking,true);
  assert.equal(b.impacts.length,0);
  advance(b,0.3);
  assert.equal(b.impacts[0].kind,'claw');
  assert.equal(m.hp,6);
  advance(b,0.4);
  assert.equal(b.impacts[0].kind,'counter');
  assert.equal(m.hp,3);
  assert.deepEqual(b.snapshot(),before);
  r.x=x+160;
  advance(b,0.4);
  assert.equal(m.rival,null);
  assert.equal(b.impacts[0].kind,'siege');
  assert.ok(b.sites[0].hp<before.sites[0].hp);
  b.reset();
  assert.equal(b.impacts.length,0);
});

test('residents chase a distant monster, collect its corpse and resume strolling', () => {
  const battle = createBattle(config, 1000, () => 0.12);
  const homes = battle.residents.map((resident) => resident.x);
  battle.spawn().x = battle.center()<500 ? 920 : 80;
  advance(battle, 2.5);
  assert.ok(battle.residents.some((resident, i) => resident.x !== homes[i]));
  advance(battle, 20);
  assert.equal(battle.monsters.length, 0);
  assert.equal(battle.corpses.length, 0);
  assert.equal(battle.town.materials, 1);
  assert.ok(battle.residents.every(r=>r.activity==='stroll'));
  assert.equal(battle.isBusy(), false);
});

test('the 60 monster limit transfers excess spawn health instead of dropping it', () => {
  const battle = createBattle(config, 1000, () => 0.5);
  for (let i = 0; i < 150; i++) battle.spawn();
  assert.equal(battle.monsters.length, config.maxMonsters);
  assert.equal(battle.monsters.reduce((sum, monster) => sum + monster.hp, 0), 150 * config.monsterBaseHealth);
  assert.ok(battle.monsters.every((monster) => monster.hp === monster.maxHp));
});

test('each input spawns exactly one monster at every civilization level',()=>{
  for(const roll of [0.25,0.75]){
    const b=createBattle(config,1920,()=>roll);
    for(const houses of [0,3,6,9,12]){
      b.restore({houses,materials:0,health:300+20*houses,deaths:0,layoutSeed:42});
      const monster=b.spawn('字');
      assert.equal(b.monsters.length,1);
      assert.equal(monster.glyph,'字');
      assert.equal(monster.hp,config.monsterBaseHealth+config.monsterHealthPerLevel*b.level());
    }
  }
});

test('capital has no monster cap and every arrival creates a distinct monster',()=>{
  const b=createBattle(config,1920,()=>0.5);
  b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:42});
  for(let i=0;i<1000;i++) b.spawn('字');
  assert.equal(b.monsters.length,1000);
  assert.equal(new Set(b.monsters.map(m=>m.id)).size,1000);
  assert.ok(b.monsters.every(m=>m.hp===11 && m.maxHp===11 && m.glyph==='字'));
  advance(b,3);
  assert.ok(b.monsters.length>120);
  b.restore({houses:0,materials:0,health:0,deaths:1,layoutSeed:42});
  assert.equal(b.spawn(),null);
});

test('the simultaneous monster limit still increases across the first four growth stages',()=>{
  const b=createBattle(config,1920,()=>0.5);
  for(const [houses,limit] of [[0,60],[3,75],[6,90],[9,105]]){
    b.restore({houses,materials:0,health:300+20*houses,deaths:0,layoutSeed:42});
    for(let i=0;i<limit+10;i++){
      b.spawn();
      assert.equal(b.monsters.length,Math.min(i+1,limit));
    }
  }
});

test('capital siege remains unlimited after a house falls, including subsequent raids while the palace stands',()=>{
  const b=createBattle(config,1920,()=>0.5);
  b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:42});
  for(let i=0;i<130;i++) b.spawn();
  const house=b.sites.find(s=>s.id>0 && s.id<=12);
  house.hp=config.monsterDamagePerSecond/2;
  Object.assign(b.monsters[0],{target:house.id,fall:config.fallSeconds,x:b.siteX(house.id)+config.siegeRange});
  b.residents.length=0;
  advance(b,0.5);
  assert.equal(house.hp,0);
  assert.equal(b.level(),4);
  const count=b.monsters.length;
  b.spawn();
  assert.equal(b.monsters.length,count+1);
  b.monsters.length=0;
  for(let i=0;i<150;i++) b.spawn();
  assert.equal(b.monsters.length,150);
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
