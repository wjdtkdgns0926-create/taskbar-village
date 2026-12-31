'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const config=require('../src/config');
const {createBattle}=require('../src/battle');
const {createLife}=require('../src/renderer/life');
const {createScenery}=require('../src/renderer/scenery');

for(const fps of [15,30,60]){
  test('trapped animals and children settle without pivoting at '+fps+' fps',()=>{
    const life=createLife(),scene=createScenery(config);
    scene.sync(42,1000);
    const battle={phase:'alive',monsters:[{x:34,fall:3},{x:470,fall:3},{x:530,fall:3}]};
    life.herd[2].pos=0.5;life.herd[3].pos=0.024;
    scene.animals[0].x=16;scene.animals[1].x=500;
    scene.children[0].x=490;scene.children[1].x=510;
    let last,flips=0;
    for(let frame=0;frame<fps*4;frame++){
      battle.monsters[1].x=470+(frame%2?1:-1);
      life.advance(1/fps,1000,battle);scene.advance(1/fps,battle);
      const dirs=[life.herd[2].dir,life.herd[3].dir,...scene.animals.slice(0,2).map(a=>a.direction),...scene.children.map(c=>c.direction)];
      if(last&&frame>fps&&dirs.some((d,i)=>d!==last[i]))flips++;
      last=dirs;
    }
    assert.equal(flips,0);
    assert.equal(life.herd[3].pos,0.024);
    assert.equal(scene.animals[0].x,16);
    assert.ok(!life.herd[2].moving&&!life.herd[3].moving);
    battle.monsters.splice(1,1);
    for(let i=0;i<fps;i++)life.advance(1/fps,1000,battle);
    assert.ok(life.herd[2].pos<0.48);
  });
  test('a vendor between two threats holds position until a route opens at '+fps+' fps',()=>{
    const b=createBattle(config,1200);
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:43});
    const r=b.residents[3];r.x=600;
    const left=Object.assign(b.spawn(),{x:574}),right=Object.assign(b.spawn(),{x:626});
    let flips=0;
    for(let frame=0;frame<fps*3;frame++){
      left.fall=right.fall=0;
      left.x=574+(frame%2?1:-1);
      const before=r.direction;
      b.step(1/fps);
      if(before!==r.direction)flips++;
    }
    assert.equal(flips,0);
    assert.equal(r.x,600);
    b.monsters.splice(b.monsters.indexOf(left),1);
    b.step(0.1);
    assert.ok(r.x<600);
  });
}
