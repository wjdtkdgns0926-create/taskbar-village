'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {category,currentObservation,createWeather}=require('../src/local-weather');
const {createLife}=require('../src/renderer/life');
const data=code=>({current_condition:[{weatherCode:String(code)}]});
test('current rain, snow, storms and clear conditions override only real time',()=>{
  const life=createLife();
  for(const [code,kind] of [[296,'rain'],[356,'shower'],[326,'snow'],[230,'blizzard'],[113,'clear'],[248,'fog']]){
    life.configure(true,category(data(code)));
    assert.equal(life.state().weather,kind);
  }
  life.configure(false,'snow');
  assert.notEqual(life.state().weather,'snow');
  assert.throws(()=>category({}));
  assert.equal(category(data(338)),'blizzard');
  assert.equal(category(data(371)),'blizzard');
  assert.equal(category({current_condition:[{weatherDesc:[{value:'Heavy snow'}]}]}),'blizzard');
});
test('observation age is checked in UTC across midnight',()=>{
  const now=Date.UTC(2026,11,31,0,30);
  const observation=time=>({current_condition:[{observation_time:time}]});
  assert.ok(currentObservation(observation('11:45 PM'),now));
  assert.ok(currentObservation(observation('12:33 AM'),now));
  assert.ok(!currentObservation(observation('08:30 PM'),now));
});
test('manual city switches ignore stale requests and publish the latest area',async()=>{
  const queries=[],seen=[];
  const set=createWeather((sky,area,status)=>{if(status.state==='live')seen.push([sky,area]);},url=>new Promise(done=>queries.push({url,done})));
  set(true,'Seoul');
  set(true,'Busan');
  try{
    assert.equal(queries[1].url,'https://wttr.in/Busan?format=j1');
    queries[1].done({ok:true,json:async()=>data(296)});
    queries[0].done({ok:true,json:async()=>data(113)});
    await new Promise(setImmediate);
    assert.deepEqual(seen,[['rain','Busan']]);
  }finally{set(false);}
});
test('weather cancels old requests and falls back offline',async()=>{
  let resolve,signal;
  const seen=[];
  const set=createWeather((v,_area,status)=>seen.push([v,status.state]),(_,opts)=>new Promise(r=>{resolve=r;signal=opts.signal}));
  set(true);set(false);
  assert.ok(signal.aborted);
  resolve({ok:true,json:async()=>data(296)});
  await new Promise(setImmediate);
  assert.deepEqual(seen,[[null,'loading'],[null,'off']]);
  const offline=createWeather((v,_area,status)=>seen.push([v,status.state]),async()=>{throw Error()});
  offline(true);
  await new Promise(setImmediate);
  offline(false);
  assert.deepEqual(seen,[[null,'loading'],[null,'off'],[null,'loading'],[null,'failed'],[null,'off']]);
});

test('auto location falls back to the official alternate host and renders heavy snow',async()=>{
  const calls=[],seen=[],life=createLife();
  const set=createWeather((sky,area,status)=>{
    life.configure(true,sky);seen.push({sky,area,status:status.state});
  },async url=>{
    calls.push(url);
    if(url.includes('wttr.in'))return {ok:true,json:async()=>{throw Error('invalid JSON');}};
    return {ok:true,json:async()=>({...data(338),nearest_area:[{areaName:[{value:'Seoul'}]}]})};
  });
  try{
    set(true);
    await new Promise(setImmediate);
    assert.deepEqual(calls,['https://wttr.in/?format=j1','https://wttr.is/?format=j1']);
    assert.deepEqual(seen.at(-1),{sky:'blizzard',area:'Seoul',status:'live'});
    assert.equal(life.state().weather,'blizzard');
  }finally{set(false);}
});

test('transient failures keep last known snow, retry quickly and refresh to actual rain',async()=>{
  let clock=Date.UTC(2026,11,31),job=null,offline=false,code=326;
  const seen=[];
  const set=createWeather((sky,area,status)=>seen.push({sky,area,...status}),async()=>{
    if(offline)throw Error('offline');
    return {ok:true,json:async()=>data(code)};
  },{now:()=>clock,schedule:(fn,ms)=>(job={fn,ms}),cancel:()=>{job=null;}});
  const idle=()=>new Promise(setImmediate);
  try{
    set(true,'Seoul');await idle();
    assert.equal(seen.at(-1).sky,'snow');
    assert.equal(job.ms,5*60*1000);
    const firstAt=seen.at(-1).at;
    offline=true;clock+=job.ms;job.fn();await idle();
    assert.equal(seen.at(-1).state,'cached');
    assert.equal(seen.at(-1).sky,'snow');
    assert.equal(seen.at(-1).at,firstAt);
    assert.equal(job.ms,90*1000);
    offline=false;code=296;clock+=job.ms;job.fn();await idle();
    assert.equal(seen.at(-1).state,'live');
    assert.equal(seen.at(-1).sky,'rain');
    code=113;set.refresh();await idle();
    assert.equal(seen.at(-1).sky,'clear');
    offline=true;clock+=31*60*1000;set.refresh();await idle();
    assert.equal(seen.at(-1).state,'failed');
    assert.equal(seen.at(-1).sky,null);
  }finally{set(false);}
});

test('explicit real-time selection enables local weather without overriding a saved opt-out at startup',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../src/main.js'),'utf8');
  const functions=source.slice(source.indexOf('function syncWeather()'),source.indexOf('function updateTray()'));
  const world={realtime:true,localWeather:false,city:''},calls=[],saved=[];
  const enableWeather=(on,city)=>calls.push([on,city]);
  enableWeather.refresh=()=>calls.push('refresh');
  const context=vm.createContext({world,enableWeather,sky:null,weatherInfo:'',weatherStatus:'off',
    paused:false,hidden:false,locked:false,suspended:false,quitting:false,
    path,app:{getPath:()=>'.'},publishWorld(){},updateTray(){},
    require:()=>({writeFileSync:(_,contents)=>saved.push(JSON.parse(contents)),renameSync(){}})});
  vm.runInContext(functions+';syncWeather();',context);
  assert.deepEqual(calls.at(-1),[false,'']); // No unsolicited network request on launch.
  vm.runInContext("setWorld('realtime',true)",context);
  assert.deepEqual(calls.at(-1),[true,'']);
  assert.equal(saved.at(-1).localWeather,true);
  vm.runInContext("setWorld('city','Seoul')",context);
  assert.deepEqual(calls.at(-1),[true,'Seoul']);
  vm.runInContext("setWorld('realtime',true)",context);
  assert.equal(calls.at(-1),'refresh');
  vm.runInContext("setWorld('localWeather',false)",context);
  assert.deepEqual(calls.at(-1),[false,'Seoul']);
  vm.runInContext("setWorld('realtime',false);setWorld('realtime',true)",context);
  assert.deepEqual(calls.at(-1),[true,'Seoul']);
  vm.runInContext('locked=true;syncWeather()',context);
  assert.deepEqual(calls.at(-1),[false,'Seoul']);
});
