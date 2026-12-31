const test = require('node:test');
const assert = require('node:assert/strict');
const {createBattle} = require('../src/battle');
const config = require('../src/config');
test('isolated stalls and schools never trap a visitor in repeated rests',()=>{
  for(const [layoutSeed,houses,width] of [[3,3,720],[9,6,720],[7,3,720],[3,3,1920]]){
    const b=createBattle(config,width);
    b.restore({houses,materials:0,health:300+20*houses,deaths:0,layoutSeed});
    const idle=new Map();
    for(let frame=0;frame<1200;frame++){
      b.step(1/15);
      for(const r of b.residents){
        const previous=idle.get(r.id);
        if(!previous || Math.abs(previous.x-r.x)>1 || r.activity==='upgrade'){
          idle.set(r.id,{x:r.x,frame});
        } else {
          assert.ok(frame-previous.frame<60,'resident '+r.id+' stuck at '+r.activity);
        }
      }
    }
  }
});
test('unassigned guards keep moving during a prolonged raid',()=>{
  const b=createBattle(config,720);
  b.restore({houses:9,materials:0,health:480,deaths:0,layoutSeed:0});
  Object.assign(b.spawn(),{hp:999,maxHp:999,x:b.center(),fall:config.fallSeconds});
  const positions=new Map();
  for(let i=0;i<450;i++){
    b.step(1/15);
    if(i<300) continue;
    for(const r of b.residents.filter(r=>r.role==='guard' && !r.attacking)){
      if(!positions.has(r.id)) positions.set(r.id,new Set());
      positions.get(r.id).add(Math.round(r.x));
    }
  }
  assert.equal(positions.size,2);
  for(const xs of positions.values()) assert.ok(xs.size>10);
});
test('capital residents take four distinct homes and revert when the capital shrinks',()=>{
  const b=createBattle(config,1440);
  for(let layoutSeed=0;layoutSeed<200;layoutSeed++){
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed});
    const nobles=b.residents.filter(r=>r.role==='noble');
    assert.equal(b.residents.length,15);
    assert.equal(nobles.length,4);
    assert.equal(b.residents.filter(r=>r.role==='teacher').length,2);
    assert.equal(new Set(nobles.map(r=>r.x)).size,4);
    for(const side of [-1,1]){
      const group=nobles.filter(r=>Math.sign(r.x-b.center())===side);
      const capacity=b.sites.filter(s=>s.id>0 && s.id<=12 && Math.sign(b.siteX(s.id)-b.center())===side).length;
      assert.equal(group.length,Math.max(4-(12-capacity),Math.min(2,capacity)));
      for(const r of group) assert.ok(b.sites.some(s=>s.id>0 && s.id<=12 && b.siteX(s.id)===r.x));
    }
  }
  const house=b.sites[1];
  house.hp=0.001;
  Object.assign(b.spawn(),{x:b.siteX(house.id),target:house.id,fall:config.fallSeconds});
  for(let i=0;i<10;i++) b.step(0.1);
  assert.equal(b.level(),4);
  assert.ok(b.residents.some(r=>r.role==='noble'));
  b.restore(b.snapshot());
  assert.equal(b.level(),4);
  assert.equal(b.residents[14].role,'king');
});

test('scholars and nobles warn, evade and reinforce the palace, then resume daily life',()=>{
  const b=createBattle(config,1440);
  b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:2});
  const school=b.sites.find(s=>s.kind==='school');
  for(const offset of [-1.3,-0.65,0,0.65,1.3]){
    Object.assign(b.spawn(),{x:b.center()+offset*b.spacing(),target:0});
  }
  Object.assign(b.spawn(),{x:b.siteX(school.id),target:school.id});
  const responders=b.residents.filter(r=>['teacher','noble'].includes(r.role));
  const alerted=new Set(),fighters=new Set();
  for(let i=0;i<900;i++){
    b.step(1/30);
    for(const r of responders){
      if(r.activity==='warn' || (r.activity==='flee' && r.moving)) alerted.add(r.id);
      if(r.attacking) fighters.add(r.id%2);
      assert.ok(Number.isFinite(r.x));
    }
    if(i===0) assert.ok(responders.filter(r=>r.role==='teacher').every(r=>r.activity==='flee'));
  }
  assert.equal(alerted.size,6);
  assert.equal(fighters.size,2);
  assert.equal(b.monsters.length,0);
  for(const r of responders) assert.equal(r.activity,r.role==='teacher'?'teach':'stroll');
});

test('nobles walk and rest without reversing in place when a distant raider remains',()=>{
  for(const [width,layoutSeed,fps] of [[1920,2,15],[1366,0,30],[720,43,30],[3440,71,15]]){
    const b=createBattle(config,width,()=>0.5);
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed});
    const noble=b.residents.filter(r=>r.role==='noble').reduce((a,r)=>r.x>a.x?r:a);
    const anchor=noble.x;
    // Keep one distant threat in the air: the raid is still active, but this
    // resident should be able to stroll around their home in safety.
    const m=Object.assign(b.spawn(),{x:25,target:1});
    let prev=0, min=anchor,max=anchor,resting=false;
    for(let i=0;i<20*fps;i++){
      m.fall=0;
      const x=noble.x;
      b.step(1/fps);
      const dir=Math.sign(noble.x-x);
      assert.ok(!dir||!prev||dir===prev,'adjacent walking frames reversed direction');
      prev=dir;
      assert.equal(noble.activity,'stroll');
      min=Math.min(min,noble.x);max=Math.max(max,noble.x);
      resting||=!noble.moving;
    }
    assert.equal(b.monsters.length,1);
    assert.ok(max-min>b.spacing()*0.5);
    assert.ok(resting);
  }
});

test('all four nobles finish returning home and resume normal walks after combat',()=>{
  for(const [width,layoutSeed,fps] of [[1920,2,15],[1366,0,30],[720,43,30],[3440,71,15]]){
    const b=createBattle(config,width,()=>0.5);
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed});
    const nobles=b.residents.filter(r=>r.role==='noble');
    const records=nobles.map(r=>({r,anchor:r.x,prev:0,min:Infinity,max:-Infinity,resting:false}));
    for(const r of nobles) Object.assign(b.spawn(),{x:r.x,target:0});
    for(let i=0;i<60*fps&&b.monsters.length;i++) b.step(1/fps);
    assert.equal(b.monsters.length,0);
    assert.equal(b.level(),4);
    for(let i=0;i<25*fps;i++){
      const before=records.map(({r})=>({x:r.x,activity:r.activity}));
      b.step(1/fps);
      for(const [j,s] of records.entries()){
        const {r,anchor}=s;
        assert.ok(!r.attacking && !r.caution && r.signal===null);
        if(before[j].activity==='return' && r.activity==='stroll')
          assert.ok(Math.abs(before[j].x-anchor)<0.02,'started strolling before reaching home');
        if(i<10*fps) continue;
        const dir=Math.sign(r.x-before[j].x);
        assert.ok(!dir||!s.prev||dir===s.prev,'repeated direction reversal after raid');
        s.prev=dir;
        assert.equal(r.activity,'stroll');
        assert.ok(Math.abs(r.x-anchor)<=b.spacing()*0.5+0.01);
        s.min=Math.min(s.min,r.x);s.max=Math.max(s.max,r.x);
        s.resting||=!r.moving;
      }
    }
    for(const s of records){
      assert.ok(s.max-s.min>b.spacing()*0.5);
      assert.ok(s.resting);
    }
  }
});

test('idle villagers walk and pause independently before any house exists',()=>{
  const b=createBattle(config,1440);
  const initial=b.snapshot();
  const positions=b.residents.map(()=>new Set());
  let mixed=false;
  for(let i=0;i<450;i++){
    b.step(1/15);
    for(const r of b.residents) positions[r.id].add(Math.round(r.x));
    mixed ||= b.residents.some(r=>r.moving) && b.residents.some(r=>!r.moving);
  }
  assert.ok(mixed);
  assert.ok(positions.every(p=>p.size>30));
  assert.deepEqual(b.snapshot(),initial);
});

test('vendors and king stroll within their posts, including after resize and attack',()=>{
  for(const layoutSeed of [0,1,4,8]){
    const b=createBattle(config,1920);
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed});
    const market=b.sites.find(s=>s.kind==='market');
    for(const w of [1920,720,1366]){
      b.resize(w);
      const movers=new Set(), resting=new Set();
      for(let i=0;i<450;i++){
        if(i===100) b.spawn().x=b.center();
        b.step(1/15);
        for(const r of b.residents.filter(r=>['merchant','king'].includes(r.role))){
          const king=r.role==='king';
          const x=king?b.center():b.siteX(market.id);
          if(!king && ['return','defend','flee'].includes(r.activity)) continue;
          assert.ok(Math.abs(r.x-x)<=b.spacing()*(king?0.61:0.44));
          if(['stroll','trade'].includes(r.activity)) (r.moving?movers:resting).add(r.id);
        }
      }
      assert.equal(movers.size,3);
      assert.equal(resting.size,3);
      assert.equal(b.residents[2].activity,'trade');
      assert.equal(b.residents[3].activity,'trade');
      assert.equal(b.residents[14].activity,'stroll');
    }
  }
});
test('market raid sends one vendor fleeing and another into combat, then both return',()=>{
  for(const width of [720,1366,3440]){
    const b=createBattle(config,width);
    b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:43});
    const market=b.sites.find(s=>s.kind==='market');
    const x=b.siteX(market.id);
    const fighter=b.residents[2],runner=b.residents[3];
    const m=Object.assign(b.spawn(),{x,target:market.id});
    const initial=runner.x;
    b.step(0.1);
    assert.equal(runner.activity,'flee');
    assert.ok(runner.x>initial);
    assert.equal(fighter.activity,'defend');
    let hit=false, returned=false;
    for(let i=0;i<600;i++){
      b.step(1/30);
      assert.ok(runner.x>=18 && runner.x<=width-18);
      if(m.rival===fighter.id && fighter.attacking && m.hp<m.maxHp) hit=true;
      if(runner.activity==='return') returned=true;
    }
    assert.ok(hit && returned);
    assert.equal(b.monsters.length,0);
    assert.equal(market.hp,config.buildingHP.market);
    assert.equal(fighter.activity,'trade');
    assert.equal(runner.activity,'trade');
  }
});
test('royal ride reaches shelter, turns back on a second raid and ends outdoors',()=>{
  const b=createBattle(config,1440);
  b.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:2});
  const king=b.residents[14], saved=b.snapshot();
  b.spawn();
  b.step(0.2);
  assert.equal(king.activity,'enterPalace');
  b.resize(720);
  for(let i=0;i<16;i++) b.step(0.1);
  assert.equal(king.activity,'shelter');
  assert.equal(king.x,b.center());
  b.monsters.length=0;
  for(let i=0;i<8;i++) b.step(0.1);
  assert.equal(king.activity,'leavePalace');
  const p=king.ride.progress;
  b.spawn();
  b.step(0.1);
  assert.ok(king.ride.progress>p);
  b.monsters.length=0;
  for(let i=0;i<35;i++) b.step(0.1);
  assert.equal(king.activity,'stroll');
  assert.equal(king.ride,null);
  assert.deepEqual(b.snapshot(),saved);
  b.spawn();
  b.step(0.1);
  b.sites[0].hp=0;
  b.step(0.1);
  assert.equal(king.ride,null);
  assert.notEqual(king.role,'king');
});
test('seeded towns fit the whole screen, from edge halls to central halls, with stable separated lots', () => {
  const b=createBattle(config,1600);
  const centers=new Set(), splits=new Set(), courtyards=new Set();
  for(let layoutSeed=0;layoutSeed<1000;layoutSeed++){
    const state={houses:2,materials:0,health:300,deaths:0,layoutSeed};
    b.restore(state);
    const first=b.houseX(0);
    b.restore({...state, houses:12});
    assert.equal(b.houseX(0),first);
    const positions=()=>b.sites.map(s=>b.siteX(s.id));
    const before=positions();
    b.restore(b.snapshot());
    assert.deepEqual(positions(),before);
    for(const width of [720,1366,1920,3440]){
      b.resize(width);
      const hall=b.center();
      assert.ok(hall>=width*0.07 && hall<=width*0.93);
      centers.add(Math.round(hall/width*100));
      const s=b.spacing();
      const xs=positions().sort((a,b)=>a-b);
      assert.ok(xs[0]>s/2 && xs.at(-1)<width-s/2);
      const i=xs.indexOf(hall);
      splits.add(i);
      assert.ok(hall-s*0.96>=0 && hall+s*0.96<=width);
      assert.ok(s>=width*0.035 || s===124);
      if(i>0 && i<xs.length-1){
        const diff=(hall-xs[i-1])-(xs[i+1]-hall);
        courtyards.add(Math.sign(diff));
        assert.ok(Math.abs(diff)>0.19*s);
      }
      if(hall<width*0.2) assert.ok(i<=3);
      if(hall>width*0.8) assert.ok(i>=11);
      if(hall>width*0.4 && hall<width*0.6) assert.ok(i>=4 && i<=10);
      assert.ok(xs.every((x,j)=> (!j || x-xs[j-1]>s) && (x===hall || Math.abs(x-hall)>1.5*s)));
    }
  }
  assert.ok(centers.size>80);
  assert.equal(splits.size,15);
  assert.equal(courtyards.size,2);
});
test('four growth patterns match previews and survive a mid-build reload',()=>{
  const scattered=new Set(), outskirts=new Set();
  for(let seed=0;seed<200;seed++){
    let rng=seed;
    const b=createBattle(config,1366,()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/2**32));
    const initial={houses:0,materials:360,health:300,deaths:0,layoutSeed:seed};
    b.restore({...initial,houses:12});
    const order=b.sites.slice(1,13).map(s=>s.id);
    assert.equal(new Set(order).size,12);
    const street=order.map(id=>b.siteX(id)).sort((a,b)=>a-b);
    b.restore(initial);
    b.step(0.1);
    b.restore(b.snapshot());
    for(let i=0;i<350 && b.town.houses<3;i++) b.step(0.1);
    const houses=b.sites.filter(s=>s.kind==='straw' && s.hp);
    assert.equal(houses.length,3);
    assert.deepEqual(houses.map(s=>s.id),order.slice(0,3));
    const [a,c,d]=houses.map(s=>b.siteX(s.id));
    switch(seed%4){
      case 0:
        assert.ok(houses.every(s=>s.id<=4));
        break;
      case 1:
        assert.ok(Math.min(c,d)<a && a<Math.max(c,d));
        assert.ok((c-b.center())*(d-b.center())>0);
        outskirts.add(Math.sign(a-b.center()));
        break;
      case 2:
        if(street[0]<b.center() && street.at(-1)>b.center()){
          assert.ok(Math.min(a,c)<=street[1] && Math.max(a,c)>=street.at(-2));
        } else {
          const inward=[...street].sort((x,y)=>Math.abs(y-b.center())-Math.abs(x-b.center()));
          assert.ok(inward.slice(0,2).includes(a) && inward.slice(0,3).includes(c));
        }
        break;
      case 3:
        scattered.add(houses[0].id);
    }
  }
  assert.equal(outskirts.size,2);
  assert.ok(scattered.size>=10);
});
test('one-sided villages grow into complete capitals without moving existing sites',()=>{
  const b=createBattle(config,1920);
  for(const [layoutSeed,side] of [[7,1],[43,-1]]){
    for(const width of [720,1920,3440]){
      b.resize(width);
      b.restore({houses:0,materials:10000,health:300,deaths:0,layoutSeed});
      const hall=b.center();
      const assigned=new Map();
      for(let i=0;i<3000 && (b.level()<4 || b.sites.some(s=>s.work));i++){
        b.step(0.1);
        for(const s of b.sites){
          const x=b.siteX(s.id);
          if(assigned.has(s.id)) assert.equal(x,assigned.get(s.id));
          assigned.set(s.id,x);
          if(s.id!==0) assert.equal(Math.sign(x-hall),side);
        }
        for(const r of b.residents) assert.ok(Number.isFinite(r.x) && r.x>=0 && r.x<=width);
      }
      assert.equal(b.town.houses,12);
      assert.equal(b.sites.length,15);
      assert.ok(b.sites.every(s=>s.hp>0 && !s.work));
      assert.equal(b.center(),hall);
      assert.deepEqual(b.sites.map(s=>b.siteX(s.id)),Array.from(assigned.values()));
    }
  }
});
test('old occupied plots are skipped without moving a house or interrupting work',()=>{
  const b=createBattle(config,1366);
  b.restore({houses:2,materials:180,health:340,deaths:0,layoutSeed:2});
  const save=b.snapshot();
  save.sites[1].id=1;
  Object.assign(save.sites[2],{id:2,hp:0,work:'build',progress:0.6});
  b.restore(save);
  assert.deepEqual(b.snapshot(),save);
  const coords=b.sites.map(s=>b.siteX(s.id));
  for(let i=0;i<300;i++) b.step(0.1);
  assert.equal(b.town.houses,3);
  assert.deepEqual(b.sites.slice(0,3).map(s=>b.siteX(s.id)),coords);
  assert.ok(b.sites[3].id>2);
});
test('retrofits, civilian routines, palace patrol and mobilization', () => {
  const b=createBattle(config,1600,()=>0.1);
  for(const n of [3,6,7,9,12]){
    b.restore({houses:n,materials:0,health:300+20*n,deaths:0});
    b.step(0.1);
    assert.equal(Array.from({length:n},(_,i)=>b.tiled(i)).filter(Boolean).length,[0,1,3,7,12][[3,6,7,9,12].indexOf(n)]);
    assert.equal(b.residents.filter(r=>r.activity==='trade').length,2);
    assert.equal(b.residents.filter(r=>r.activity==='teach').length,n>=6?2:0);
    assert.equal(b.residents.filter(r=>r.role==='guard').length,n>=9?3:0);
  }
  const king=b.residents.find(r=>r.role==='king');
  for(let i=0;i<300;i++) b.step(0.1);
  assert.ok(Math.abs(king.x-b.center())<60);
  b.spawn();
  for(let i=0;i<65;i++) b.step(1/30);
  assert.equal(king.activity,'shelter');
  assert.ok(b.residents.some(r=>r.role==='guard' && r.activity==='defend'));
  for(let i=0;i<600;i++) b.step(1/30);
  assert.equal(b.town.materials,1);
  assert.equal(b.residents[4].activity,'teach');
});
