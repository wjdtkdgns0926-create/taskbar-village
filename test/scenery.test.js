'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const config=require('../src/config');
const {createBattle}=require('../src/battle');
const {createScenery,cleanScenery,SEASONS,SEASON_SECONDS}=require('../src/renderer/scenery');

test('tree paper wash fades without erasing petals, leaves, bark, snow or other sprites',()=>{
  const width=1261;
  const data=new Uint8ClampedArray(width*700*4);
  const samples=[
    [120,220,[228,216,210,114],0],
    [26,440,[243,241,216,204],0],
    [710,440,[251,230,185,190],0],
    [990,140,[226,217,211,227],0],
    [100,85,[251,190,197,245],245],
    [410,90,[98,135,70,248],248],
    [810,420,[255,201,56,232],232],
    [1060,160,[124,79,39,225],225],
    [1050,210,[246,245,241,241],241],
    [100,690,[229,224,220,210],210]
  ];
  for(const [x,y,rgba] of samples)data.set(rgba,4*(y*width+x));
  cleanScenery(data,width);
  for(const [x,y,rgba,alpha] of samples){
    const offset=4*(y*width+x);
    assert.deepEqual([...data.slice(offset,offset+4)],[...rgba.slice(0,3),alpha]);
  }
});

function setup(width=1280,seed=42){
  const b=createBattle(config,width,()=>0.5);
  b.restore({houses:0,health:300,materials:0,deaths:0,layoutSeed:seed});
  const scene=createScenery(config);scene.sync(b.town.layoutSeed,width);return {b,scene};
}
test('scenery cycles through all seasons and wraps without changing battle state',()=>{
  const {b,scene}=setup();const before=b.snapshot();
  assert.deepEqual(SEASONS,['spring','summer','autumn','winter']);
  for(let i=0;i<4;i++){assert.equal(scene.season(),i);scene.advance(SEASON_SECONDS,b);}
  assert.equal(scene.season(),0);assert.deepEqual(b.snapshot(),before);
  scene.setSeason(3);assert.equal(scene.season(),3);
  scene.setSeason(8);assert.equal(scene.season(),3);
  scene.advance(6,b);scene.sync(313,1280);assert.equal(scene.season(),3);
});

test('the well and creek stay put across all village growth stages',()=>{
  for(const width of [360,1280,2560]) for(const seed of [0,1,42,12345]){
    const {b,scene}=setup(width,seed);
    const before=JSON.stringify(scene.fixturePositions(b));
    for(const houses of [3,6,9,12]){
      b.restore({houses,health:300+20*houses,materials:0,deaths:0,layoutSeed:seed});
      scene.sync(b.town.layoutSeed,width);
      assert.equal(JSON.stringify(scene.fixturePositions(b)),before);
      const {well,creek}=scene.fixturePositions(b);
      assert.ok(well.x>=0 && well.x<=width);
      assert.ok(creek.x-creek.span/2>=-1e-7 && creek.x+creek.span/2<=width+1e-7);
    }
    assert.ok(scene.trees.every(t=>t.x>0&&t.x<width));
  }
});

test('cats and dogs stroll, flee nearby grounded monsters and resume normal life',()=>{
  const {b,scene}=setup();
  const cat=scene.animals.find(a=>a.kind==='cat'),dog=scene.animals.find(a=>a.kind==='dog');
  const bird=scene.animals.find(a=>a.kind==='bird');
  const initial=[cat.x,dog.x,bird.x];
  for(let i=0;i<170;i++)scene.advance(0.1,b);
  assert.notEqual(cat.x,initial[0]);assert.notEqual(dog.x,initial[1]);assert.notEqual(bird.x,initial[2]);
  const threat=Object.assign(b.spawn(),{x:cat.x-5,fall:0});
  scene.advance(0.1,b);assert.equal(cat.fleeing,false);
  threat.x=cat.x-5;threat.fall=config.fallSeconds;
  const x=cat.x;scene.advance(0.1,b);assert.equal(cat.fleeing,true);assert.ok(cat.x>x);
  b.monsters.length=0;scene.advance(0.1,b);assert.equal(cat.fleeing,false);
  b.resize(360);scene.sync(b.town.layoutSeed,360);
  assert.ok(scene.animals.every(a=>a.x>=0&&a.x<=360));
});

test('friends take turns leading, pause and stay separate from the simulation',()=>{
  const {scene,b}=setup();
  const before=b.snapshot(),count=b.residents.length;
  const [a,c]=scene.children;
  const starts=[a.x,c.x];
  const leads=new Set();
  let paused=false;
  for(let i=0;i<400;i++){
    scene.advance(0.05,b);
    if(!a.moving&&!c.moving)paused=true;
    if(a.moving&&c.moving&&a.direction===c.direction)leads.add(Math.sign(a.target-c.target)*a.direction);
  }
  assert.equal(leads.size,2);
  assert.ok(paused);
  assert.notEqual(a.x,starts[0]);assert.notEqual(c.x,starts[1]);
  assert.deepEqual(b.snapshot(),before);assert.equal(b.residents.length,count);
});

test('children flee falling monsters independently, reunite and restart play',()=>{
  const {scene,b}=setup();
  const [a,c]=scene.children;
  a.x=480;c.x=520;
  const m=Object.assign(b.spawn(),{x:500,fall:0});
  scene.advance(0.1,b);
  assert.ok(a.fleeing&&c.fleeing&&a.x<480&&c.x>520);
  for(let i=0;i<30;i++)scene.advance(0.1,b);
  assert.ok(!a.moving&&!c.moving&&a.x<=345&&c.x>=655);
  assert.equal(m.hp,m.maxHp);
  b.monsters.length=0;
  scene.advance(0.1,b);
  assert.ok(!a.fleeing&&!c.fleeing&&a.direction===1&&c.direction===-1);
  let reunited=false,playing=false;
  for(let i=0;i<70;i++){
    scene.advance(0.1,b);
    if(!a.moving&&!c.moving&&Math.abs(c.x-a.x)<=33)reunited=true;
    if(reunited&&a.moving&&c.moving)playing=true;
  }
  assert.ok(reunited&&playing);
});

test('friends avoid crossing threats and stay on screen at edges and after resize',()=>{
  const {scene,b}=setup();
  const [a,c]=scene.children;
  a.x=285;c.x=310;
  b.spawn().x=250;b.spawn().x=420;
  for(let i=0;i<50;i++)scene.advance(0.1,b);
  assert.ok(a.x>250&&c.x<420&&c.x-a.x>15);
  b.monsters.pop();b.monsters[0].x=300;
  for(let i=0;i<50;i++)scene.advance(0.1,b);
  assert.ok(a.x>=455&&c.x-a.x>=18);
  scene.sync(b.town.layoutSeed,360);
  scene.advance(0.1,b);
  assert.ok(scene.children.every(child=>child.x>=14&&child.x<=346));
});

test('all four seasonal atlas rows and wildlife render through the scenery layer',()=>{
  const {b,scene}=setup();
  const calls=[];
  const ctx={globalAlpha:1,save(){},restore(){},translate(){},scale(){},beginPath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},closePath(){},stroke(){},fill(){},ellipse(){},drawImage(...args){calls.push(args);}};
  const atlas={naturalWidth:1261,naturalHeight:1247};
  for(let season=0;season<4;season++){
    scene.setSeason(season);calls.length=0;
    scene.drawBackground(ctx,atlas,300,b);scene.drawWell(ctx,atlas,300,b);scene.drawAnimals(ctx,atlas,300);scene.drawWeather(ctx,300);
    assert.equal(calls.length,scene.trees.length+scene.plants.length+1+scene.animals.length);
    const tree=calls[0];assert.ok(Math.floor(tree[1]/315)===season);
    assert.ok(calls.some(args=>args[1]===337&&args[2]===1000));
    assert.ok(calls.some(args=>args[1]===661&&args[2]===992));
    assert.ok(calls.some(args=>args[1]===993&&args[2]===952));
  }
  const png=fs.readFileSync(path.join(__dirname,'../src/renderer/scenery-atlas.png'));
  assert.equal(png.readUInt32BE(16),1261);assert.equal(png.readUInt32BE(20),1247);
  assert.equal(png[25],6); // RGBA sprite atlas
});
test('watercolor children use distinct idle, running and shelter frames for both rows',()=>{
  const {scene}=setup();
  const png=fs.readFileSync(path.join(__dirname,'../src/renderer/children-atlas.png'));
  const atlas={naturalWidth:png.readUInt32BE(16),naturalHeight:png.readUInt32BE(20)};
  assert.equal(png[25],6);
  const calls=[];
  const ctx={save(){},restore(){},translate(){},scale(){},beginPath(){},ellipse(){},fill(){},drawImage(...args){calls.push(args);}};
  for(const [frame,moving,fleeing,phase] of [[0,false,false,0],[1,true,false,1.5],[2,true,false,0],[3,false,true,0]]){
    calls.length=0;
    for(const child of scene.children)Object.assign(child,{moving,fleeing,phase});
    scene.drawChildren(ctx,300,atlas);
    assert.deepEqual(calls.map(c=>c.slice(1,3)),[[444*frame,0],[444*frame,445]]);
  }
});
