'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const config = require('../src/config');
const villageI18n=require('../src/i18n');
const { createBattle } = require('../src/battle');
const villageScenery = require('../src/renderer/scenery');

function setup(withAtlas=false) {
  const fills = [], painted = [], labels = [], saves = [], finalSaves = [], info=[];
  const rotations=[];
  const handlers = {};
  const waiting = new Map();
  let nextFrame = 1;
  const canvas = {
    style: {},
    getContext: () => ({
      clearRect: () => { fills.length = 0; painted.length = 0; labels.length = 0; },
      fillRect(...args) { fills.push(args); painted.push({color:this.fillStyle,rect:args}); },
      fillText: (text) => labels.push(text),
      measureText: (text) => ({ width: text.length * 8 }),
      strokeRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
      save() {}, restore() {}, translate() {}, scale() {}, quadraticCurveTo() {}, closePath() {}, fill() {}, ellipse() {},
      rect(){},clip(){},drawImage() {}, rotate(angle) { rotations.push(angle); },createRadialGradient(){return {addColorStop(){}};}
    })
  };
  const document = { hidden: false, documentElement:{},querySelectorAll:()=>[], getElementById: () => canvas, addEventListener() {} };
  const window = { innerWidth: 1000, innerHeight: 300, devicePixelRatio: 1.5, addEventListener() {}, village: {
    onSpawn: (callback) => { handlers.spawn = callback; },
    onLanguage: (callback) => {handlers.language=callback;},
    onOpacity: (callback) => {handlers.opacity=callback;},
    onInfoToggle: (callback) => { handlers.info=callback; },
    showInfo: data => info.push(data),
    onClear: (callback) => { handlers.clear = callback; },
    onPause: (callback) => { handlers.pause = callback; },
    onResume: (callback) => { handlers.resume = callback; },
    onRestore: (callback) => { handlers.restore = callback; },
    onSaveRequest: (callback) => { handlers.saveRequest = callback; },
    save: (state) => saves.push(state), saveFinal: (state) => finalSaves.push(state)
  } };
  let battle;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/renderer/renderer.js'), 'utf8'), {
    Image: withAtlas ? class { naturalWidth=1260; naturalHeight=1247; } : undefined,
    villageConfig: config,
    villageI18n,
    villageScenery,
    villageLife:require('../src/renderer/life'),
    createVillageBattle: (c, w) => (battle = createBattle(c, w, () => 0.5)),
    document, window,
    requestAnimationFrame: (callback) => { const id = nextFrame++; waiting.set(id, callback); return id; },
    cancelAnimationFrame: (id) => waiting.delete(id)
  });
  handlers.resume();
  return { fills, painted, labels, canvas, handlers, waiting, battle, saves, finalSaves, rotations, info, document, tick(now) {
    const first = waiting.entries().next().value;
    if (first) { waiting.delete(first[0]); first[1](now); }
  } };
}

test('overlay opacity changes only the canvas presentation, not simulation or state',()=>{
  const scene=setup(true);
  const before=scene.battle.snapshot();
  for(const value of [0.48,0.28,0.42,1]){
    scene.handlers.opacity(value);
    assert.equal(scene.canvas.style.opacity,String(value));
    assert.deepEqual(scene.battle.snapshot(),before);
  }
  for(const invalid of [NaN,0,2,'0.28',null]) scene.handlers.opacity(invalid);
  assert.equal(scene.canvas.style.opacity,'1');
});

test('info starts off, publishes only changes and reopens at the current hall even when paused',()=>{
  const scene=setup(true);
  const {info,handlers,battle}=scene;
  scene.tick(0);
  scene.tick(100);
  assert.equal(info.length,0);
  assert.ok(!scene.labels.some(s=>String(s).includes('재료')));
  handlers.info(true);
  assert.equal(info[0].x,battle.center());
  assert.match(info[0].text,/시골 마을/);
  scene.tick(200);
  assert.equal(info.length,1);
  handlers.spawn();
  scene.tick(300);
  assert.match(info[1].text,/괴물 1/);
  handlers.info(false);
  handlers.pause();
  handlers.restore({houses:12,health:540,materials:22,deaths:0,layoutSeed:42});
  assert.equal(info.length,2);
  handlers.info(true);
  assert.equal(info[2].x,battle.center());
  assert.ok(info[2].y<info[0].y);
  assert.match(info[2].resources,/재료 22.*정지/);
  handlers.info(false);
  handlers.info(true);
  assert.deepEqual(info[3],info[2]);
});

test('renderer input signals spawn one monster at every stage for random and direct input',()=>{
  const scene=setup(true);
  for(const houses of [0,3,6,9,12]){
    scene.handlers.restore({houses,materials:0,health:300+20*houses,deaths:0,layoutSeed:42});
    scene.handlers.resume();
    scene.handlers.spawn();
    assert.equal(scene.battle.monsters.length,1);
    scene.handlers.spawn('字');
    assert.equal(scene.battle.monsters.length,2);
    assert.equal(scene.battle.monsters[1].glyph,'字');
    scene.handlers.pause();
    scene.handlers.spawn('字');
    assert.equal(scene.battle.monsters.length,2);
  }
});

test('renderer accepts typing during reconstruction before the hall is standing',()=>{
  const scene=setup(true);
  const saved=scene.battle.snapshot();
  scene.handlers.restore({...saved,phase:'rebuilding',sites:saved.sites.map(s=>({...s,hp:0,work:'clear',progress:0.1}))});
  scene.handlers.resume();
  scene.handlers.spawn('A');
  assert.equal(scene.battle.monsters.length,1);
  scene.tick(0);
  scene.tick(34);
  assert.equal(scene.battle.phase,'rebuilding');
  assert.ok(scene.labels.includes('A'));
});

test('language changes immediately translate live information without resetting actors or saves',()=>{
  const scene=setup(true);
  const {battle,handlers,info,document}=scene;
  handlers.restore({houses:12,materials:22,health:540,deaths:2,layoutSeed:42});
  handlers.spawn();
  handlers.pause();
  handlers.info(true);
  const before=battle.snapshot(), monster=battle.monsters[0];
  for(const code of Object.keys(villageI18n.languages)){
    handlers.language(code);
    const data=info.at(-1);
    assert.ok(data.text.includes(villageI18n.t(code,'era4')));
    assert.ok(data.resources.includes(villageI18n.t(code,'materials')+' 22'));
    assert.ok(data.resources.includes(villageI18n.t(code,'paused')));
    assert.equal(document.documentElement.dir,code==='ar'?'rtl':'ltr');
    assert.equal(document.title,villageI18n.t(code,'title'));
    assert.equal(battle.monsters[0],monster);
    assert.deepEqual(battle.snapshot(),before);
  }
});

test('preview drag survives updates until close, then resets to hall position',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../src/renderer/preview.html'),'utf8');
  const panel={hidden:true,style:{},offsetWidth:324,offsetHeight:64,
    get offsetLeft(){return parseFloat(this.style.left);},
    get offsetTop(){return parseFloat(this.style.top);},
    setPointerCapture(id){this.pointer=id;},hasPointerCapture(id){return this.pointer===id;}};
  const canvas={getBoundingClientRect:()=>({left:0,top:230})};
  const env={window:{},villageI18n,innerWidth:1440,innerHeight:900,
    document:{getElementById:id=>id==='panel'?panel:id==='village'?canvas:{}}};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],env);
  const update=env.window.village.showInfo;
  env.window.village.onInfoToggle(on=>{if(on) update({x:700,y:130});});
  env.toggleInfo();
  assert.equal(panel.offsetLeft,538);
  assert.equal(panel.offsetTop,296);
  panel.onpointerdown({target:{closest:()=>null},pointerId:1,button:0,clientX:548,clientY:306});
  panel.onpointermove({pointerId:1,clientX:60,clientY:80});
  update({x:700,y:130,text:'왕도'});
  assert.deepEqual(panel.style,{left:'50px',top:'70px'});
  env.toggleInfo();
  assert.equal(panel.hidden,true);
  env.toggleInfo();
  assert.deepEqual(panel.style,{left:'538px',top:'296px'});
});

test('palanquin is drawn on both journeys and hidden inside the palace',()=>{
  const scene=setup(true);
  scene.handlers.restore({houses:12,materials:0,health:540,deaths:0,layoutSeed:42});
  const king=scene.battle.residents[14];
  scene.handlers.spawn();
  const seen=new Set();
  for(let t=0;t<16000;t+=34){
    scene.tick(t);
    if(!king.activity) continue;
    const poles=scene.fills.some(([x,y,w,h])=>x===-44 && y===-19 && w===88 && h===4);
    assert.equal(poles,['enterPalace','leavePalace'].includes(king.activity));
    seen.add(king.activity);
  }
  assert.deepEqual([...seen],['enterPalace','shelter','leavePalace','stroll']);
});

test('sprite animation shows siege, claw and counter without marking a defended house as attacked',()=>{
  const scene=setup(true);
  const {battle:b,handlers,labels,rotations}=scene;
  handlers.restore({houses:3,materials:0,health:360,deaths:0,layoutSeed:42});
  const x=b.houseX(2), side=Math.sign(x-b.center());
  for(const r of b.residents) if(r.role==='farmer') r.x=b.center()-side*(70+r.id*3);
  const monster=Object.assign(b.spawn('격'),{x:x-side*config.siegeRange,target:b.sites[3].id,fall:config.fallSeconds});
  const effects=new Set();
  for(let t=0;t<10000;t+=34){
    scene.tick(t);
    for(const i of b.impacts) effects.add(i.kind);
    if(b.monsters.length && monster.attacking){
      assert.ok(labels.includes('격'));
      assert.ok(!labels.includes('공격 중'));
      assert.equal(scene.painted.some(p=>p.color==='#292824'),monster.rival===null);
      assert.equal(scene.painted.some(p=>p.color==='#482e2e'),monster.rival!==null);
    }
  }
  assert.deepEqual([...effects],['siege','claw','counter']);
  assert.ok(rotations.some(a=>a>0.06) && rotations.some(a=>a< -0.06));
  assert.equal(b.monsters.length,0);
});

for(const withAtlas of [true,false]) {
  test(`health bars appear only for actively attacked targets (${withAtlas?'sprites':'fallback'})`,()=>{
    const scene=setup(withAtlas);
    const {battle:b,handlers,painted,labels}=scene;
    handlers.restore({houses:3,materials:0,health:360,deaths:0,layoutSeed:42});
    const site=b.sites[0];
    site.hp=config.buildingHP[site.kind]/2;
    const m=b.spawn('A'), other=b.spawn('B');
    m.hp=m.maxHp/2;
    const buildingBars=()=>painted.filter(p=>p.color==='#292824');
    const monsterBars=()=>painted.filter(p=>p.color===(withAtlas?'#482e2e':'rgba(24, 23, 26, 0.9)'));
    const draw=()=>handlers.pause();
    draw();
    assert.equal(buildingBars().length,0);
    assert.equal(monsterBars().length,0);
    Object.assign(m,{fall:config.fallSeconds,target:site.id,attacking:false,rival:null});
    draw();
    assert.equal(buildingBars().length,0);
    assert.equal(monsterBars().length,0);
    m.attacking=true;
    draw();
    assert.equal(buildingBars().length,1);
    assert.equal(buildingBars()[0].rect[0]+buildingBars()[0].rect[2]/2,b.siteX(site.id));
    assert.equal(monsterBars().length,0);
    assert.ok(!labels.includes('공격 중'));
    m.rival=b.residents[0].id;
    draw();
    assert.equal(buildingBars().length,0);
    assert.equal(monsterBars().length,1);
    const bar=painted.find(p=>p.color===(withAtlas?'#ed8b67':'#e88c77'));
    assert.equal(bar.rect[2],config.monsterSize/2);
    m.attacking=false; m.rival=null;
    assert.ok(other.hp===other.maxHp);
    draw();
    assert.equal(buildingBars().length,0);
    assert.equal(monsterBars().length,0);
    site.work='upgrade';site.progress=0.5;
    draw();
    assert.equal(buildingBars().length,0);
    assert.ok(painted.some(p=>p.color==='#ffcd71'));
  });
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
  assert.equal(scene.waiting.size, 1);
});

test('restore loads houses and residents; final save preserves sites without monster data', () => {
  const scene = setup();
  const saved = { houses: 3, materials: 28, health: 340, deaths: 2 };
  scene.handlers.restore(saved);
  assert.equal(scene.battle.residents.length, 6);
  assert.equal(scene.battle.level(), 1);
  scene.handlers.saveRequest();
  assert.deepEqual(scene.finalSaves[0],scene.battle.snapshot());
  assert.equal(scene.finalSaves[0].sites.length,5);
  assert.equal(scene.finalSaves[0].materials,28);
  scene.handlers.clear();
  assert.equal(scene.saves.at(-1).sites.length,1);
  assert.equal(scene.saves.at(-1).sites[0].hp,300);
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
  assert.equal(scene.waiting.size, 1);
  assert.equal(scene.battle.monsters.length, 0);
  assert.equal(scene.battle.residents.length, 3);
});
