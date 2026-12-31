'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createLife,createSky,calendar,accelerated,weather,paint,sky}=require('../src/renderer/life');
function skyCanvas(){
  const shapes=[];
  return {shapes,globalAlpha:1,save(){},restore(){},beginPath(){},stroke(){},fill(){},
    moveTo(x,y){this.start=[x,y];},
    lineTo(x,y){shapes.push(['line',...this.start,x,y,this.globalAlpha]);},
    ellipse(x,y,rx,ry){shapes.push(['oval',x,y,rx,ry,this.globalAlpha]);}};
}
test('precipitation is stable while paused, with different foreground and background paths',()=>{
  for(const kind of ['rain','shower','snow','blizzard']){
    const frame=(t,back)=>{const c=skyCanvas();sky(c,kind,1280,300,t,back);return c.shapes;};
    const front=frame(8,false),back=frame(8,true);
    assert.deepEqual(front,frame(8,false));
    assert.notDeepEqual(front,frame(8.1,false));
    assert.notDeepEqual(front,back);
    assert.ok(front.length>10&&back.length>10);
    assert.ok(front.every(shape=>shape.slice(1).every(Number.isFinite)));
    if(kind==='snow'||kind==='blizzard'){
      assert.ok(front.every(s=>s[0]==='oval'));
      assert.ok(new Set(front.map(s=>s[3])).size>10);
    }else{
      const lines=front.filter(s=>s[0]==='line');
      assert.ok(lines.every(s=>s[4]>s[2]));
      assert.ok(new Set(lines.map(s=>s[4]-s[2])).size>10);
    }
  }
});
test('rain fades over simulation time and releases the faster frame rate',()=>{
  const layer=createSky();
  const frame=(weather,t)=>{
    const c=skyCanvas();layer.draw(c,weather,1280,300,t,false);
    return c.shapes.reduce((sum,s)=>sum+s[5],0);
  };
  assert.equal(frame('clear',0),0);
  assert.equal(frame('rain',1),0);
  assert.ok(frame('rain',2)>0);
  assert.ok(frame('clear',5)>0);
  assert.ok(layer.raining);
  assert.equal(frame('clear',8),0);
  assert.ok(!layer.raining);
});
test('local calendar follows the four Korean seasons, lunar festivals and five-day markets',()=>{
  assert.deepEqual(Array.from({length:12},(_,m)=>calendar(new Date(2026,m,1)).season),[3,3,0,0,0,1,1,1,2,2,2,3]);
  for(const [m,d,name] of [[2,17,'seollal'],[6,19,'dano'],[9,25,'chuseok']]){
    assert.equal(calendar(new Date(2026,m-1,d)).holiday,name);
    assert.equal(calendar(new Date(2026,m-1,d+1)).holiday,'');
  }
  const days=Array.from({length:10},(_,i)=>calendar(new Date(2026,11,29+i)).market);
  assert.equal(days.filter(Boolean).length,2);
  assert.deepEqual(days.slice(0,5),days.slice(5));
});
test('real time refreshes at midnight, accelerated year wraps and the game clock stays separate',()=>{
  const life=createLife();
  assert.equal(life.state(new Date(2026,1,28,23,59)).season,3);
  assert.equal(life.state(new Date(2026,2,1,0)).season,0);
  assert.equal(life.state(new Date(2026,2,1,0)).night,1);
  assert.equal(life.state(new Date(2026,2,1,12)).night,0);
  assert.equal(life.time,0);
  life.configure(false);
  const battle={monsters:[]};
  for(let i=1;i<=4;i++){
    life.advance(120,1000,battle);
    assert.equal(life.state().season,i%4);
  }
  assert.equal(accelerated(161).holiday,'dano');
  assert.equal(accelerated(281).holiday,'chuseok');
  assert.equal(accelerated(401).holiday,'seollal');
  assert.deepEqual(battle,{monsters:[]});
});
test('weather stays seasonal and reproducible',()=>{
  const sample=s=>new Set(Array.from({length:200},(_,i)=>weather(s,i)));
  assert.deepEqual(sample(3),new Set(['clear','fog','snow','blizzard']));
  assert.deepEqual(sample(1),new Set(['clear','fog','shower','rain']));
  assert.ok(!sample(0).has('snow'));
});
function streetScene(season=0,progress=0.3){
  const life=createLife(),battle={phase:'alive',sites:[{kind:'hall',hp:100,id:0}],siteX:()=>450,
    spacing:()=>90,monsters:[],town:{houses:8},center:()=>450};
  const atlas={naturalWidth:1254},work={naturalWidth:1254},calls=[];
  const ctx=new Proxy({drawImage(img,x,y){calls.push([img===work?'work':'life',x,y].join());},
    createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
  function run(seconds,night,visit=()=>{},weather='clear'){
    for(let i=0;i<Math.round(seconds*30);i++){
      life.advance(1/30,900,battle);
      calls.length=0;
      paint(ctx,atlas,life,{night,season,progress,weather,market:true,holiday:'dano'},
        900,300,battle,{creek:{x:200},well:{x:300}},work,()=>calls.push("buildings"));
      visit(life.street.actors,calls);
    }
  }
  return {life,battle,run,calls,actors:life.street.actors};
}
test('distant workers get to work before the shift changes',()=>{
  const {life,battle}=streetScene();
  const ctx=new Proxy({},{get:()=>()=>{}});
  battle.siteX=()=>120;
  const seen=new Set();
  for(let i=0;i<800;i++){
    life.advance(.1,1920,battle);
    paint(ctx,null,life,{night:0,season:0,progress:.2},1920,300,battle,{creek:{x:1660},well:{x:420}},null);
    for(const a of life.street.actors.values())if(a.phase==='work')seen.add(a.key);
  }
  assert.ok(seen.has('wash')&&seen.has('fish'));
});
test('only nearby work stops, then the farmer checks the road before returning',()=>{
  const {run,actors,battle}=streetScene();
  run(10,0);
  battle.monsters.push({x:actors.get('farm').x});
  run(0.2,0);
  assert.equal(actors.get('farm').phase,'pack');
  assert.equal(actors.get('stall').phase,'work');
  run(6,0);
  assert.ok(!actors.has('farm'));
  battle.monsters.length=0;
  const phases=new Set();
  run(13,0,people=>phases.add(people.get('farm')?.phase));
  assert.ok(phases.has('look')&&phases.has('work'));
});
test('rain closes the outdoor market and clears the stall before reopening',()=>{
  const {run,actors}=streetScene();
  run(10,0);
  run(1,0,undefined,'rain');
  assert.equal(actors.get('stall').phase,'pack');
  run(8,0,undefined,'shower');
  assert.ok(!actors.has('stall'));
  run(10,0);
  assert.equal(actors.get('stall').phase,'work');
});
test('snow settles and melts, livestock rest at night, children go inside until dawn',()=>{
  const {life,battle}=streetScene();
  const scene=require('../src/renderer/scenery').createScenery();
  scene.sync(7,900);
  life.preview(3,18,'snow');
  for(let i=0;i<150;i++){
    life.advance(.1,900,battle);
    scene.advance(.1,battle,life.state().night);
    if(i===35)assert.ok(life.snow>0&&life.snow<1);
  }
  assert.equal(life.snow,1);
  assert.ok(life.herd.slice(2).every(a=>!a.moving&&a.home===0));
  assert.ok(scene.children.every(c=>c.inside===1));
  life.preview(0,0,'clear');
  for(let i=0;i<80;i++){
    life.advance(.1,900,battle);
    scene.advance(.1,battle,life.state().night);
  }
  assert.equal(life.snow,0);
  assert.ok(scene.children.every(c=>!c.inside));
});
test('both seasonal paddy layers are behind passing animals and workers',()=>{
  for(let season=0;season<4;season++){
    const {run,calls}=streetScene(season,0.97);
    for(const night of [0,1]){
      run(10,night);
      assert.equal(calls.filter(c=>c.endsWith(',986')).length,2);
      assert.ok(calls.slice(0,2).every(c=>c.endsWith(',986')));
      assert.equal(calls.filter(c=>c.startsWith('life,')&&c.endsWith(',0')).length,4);
      assert.equal(calls[2],'buildings');
      assert.ok(calls.length>7);
    }
  }
});
test('paddy stays after dusk and during raids while patrol retreats and animals flee',()=>{
  const {run,actors,battle,life,calls}=streetScene();
  run(10,0);
  assert.equal(actors.get('farm').phase,'work');
  run(12,1);
  assert.deepEqual([...actors.keys()],['patrol']);
  assert.ok(calls.includes('work,0,986'));
  const start=life.herd[0].pos;
  battle.monsters.push({x:start*900-10},{x:actors.get('patrol').x});
  run(0.1,1);
  assert.ok(life.herd[0].pos>start);
  run(10,1);
  assert.equal(actors.size,0);
  assert.ok(calls.includes('work,0,986'));
});
test('market unfolds and packs in reverse before residents disappear behind the hall',()=>{
  const {run,actors}=streetScene(),seen=new Set(),stages=new Set();
  function record(people,calls){
    for(const a of people.values()){
      if(a.depth>0&&a.depth<1&&a.door.site===0)seen.add(a.key+' '+a.phase);
    }
    for(const x of [316,627,938])if(calls.includes('work,'+x+',0'))stages.add(x);
  }
  run(10,0,record);
  assert.equal(actors.get('stall').phase,'work');
  assert.deepEqual([...stages],[316,627,938]);
  stages.clear();
  run(12,1,record);
  assert.deepEqual([...stages],[938,627,316]);
  for(const key of ['stall','farm','music0']){
    assert.ok(seen.has(key+' exit')&&seen.has(key+' enter'));
  }
  run(12,0,record);
  assert.ok(seen.has('patrol enter'));
});
test('water carrier stops at the well before returning with full buckets',()=>{
  const {run}=streetScene(),seen=new Set();
  run(48,0,people=>{
    const a=people.get('water');
    if(a?.phase==='work'&&a.x===319)seen.add('well');
    if(a?.filled&&a.phase==='enter')seen.add('home');
  });
  assert.deepEqual([...seen],['well','home']);
});
test('ambient audio starts only when enabled and closes on mute',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  let opened=0,closed=0,chirps=0,context;
  const param={setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  const node=()=>({gain:{...param},frequency:{...param},connect(n){return n;},start(){},stop(){}});
  class AudioContext{
    constructor(){context=this;opened++;this.currentTime=0;this.sampleRate=100;this.destination={};}
    createBuffer(){return {getChannelData:()=>new Float32Array(300)};}
    createGain(){return node();}
    createBiquadFilter(){return node();}
    createBufferSource(){return node();}
    createOscillator(){chirps++;return node();}
    resume(){return Promise.resolve();}
    close(){closed++;return Promise.resolve();}
  }
  const env={AudioContext};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/ambient'),'utf8'),env);
  const now={weather:'clear',night:0,season:0};
  env.villageAmbient.update(false,now);assert.equal(opened,0);
  const battle={phase:'alive',town:{houses:0},monsters:[],impacts:[],residents:[]};
  const render=()=>env.villageAmbient.update(true,now,battle,900,[],[{kind:'bird',x:200}]);
  render();assert.equal(chirps,3);
  battle.monsters.push({});
  battle.impacts.push({x:450,kind:'counter'});
  render();assert.equal(chirps,6);
  render();assert.equal(chirps,6);
  context.currentTime=0.4;
  render();assert.equal(chirps,6);
  for(let i=0;i<100;i++)battle.impacts.push({x:30,kind:'siege'});
  render();assert.equal(chirps,8);
  context.currentTime=1;
  battle.impacts.push({x:600,kind:'claw'});
  render();assert.equal(chirps,9);
  battle.monsters.length=0;
  battle.residents.push({activity:'build',x:110});
  render();assert.equal(chirps,10);
  env.villageAmbient.update(true,{...now,weather:'rain'});assert.equal(opened,1);
  env.villageAmbient.update(false,now);assert.equal(closed,1);
});
