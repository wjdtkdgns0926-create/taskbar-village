'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createRawInputSignal}=require('../src/raw-input-signal');
const {releaseChannel}=require('../src/release-channel');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

function setup(){
  const children=[],signals=[],errors=[];
  function launch(exe,args,options){
    assert.equal(exe,'helper.exe');assert.deepEqual(args,[]);
    assert.deepEqual(options,{windowsHide:true,stdio:['pipe','pipe','ignore']});
    const child=new EventEmitter();
    child.stdin=new EventEmitter();child.stdin.end=()=>{child.stopped=true;};
    child.stdout=new EventEmitter();child.kill=()=>{child.killed=true;};
    child.emitData=str=>child.stdout.emit('data',Buffer.from(str));
    children.push(child);return child;
  }
  const capture=createRawInputSignal('helper.exe',(...args)=>signals.push(args),()=>errors.push(true),launch);
  return {capture,children,signals,errors};
}

test('one ready handshake plus one byte per release; stop suppresses old child signals',()=>{
  const {capture,children,signals,errors}=setup();
  capture.start();capture.start();assert.equal(children.length,1);
  const first=children[0];first.emitData('R');first.emitData('KKK');
  assert.deepEqual(signals,[[],[],[]]);
  capture.stop();assert.equal(first.stopped,true);assert.equal(capture.running,false);
  first.emitData('K');first.emit('exit',0);first.emit('close');
  assert.equal(signals.length,3);assert.equal(errors.length,0);
  capture.start();children[1].emitData('RK');assert.equal(signals.length,4);
  capture.stop();children[1].emit('close');
});

test('invalid protocol and unexpected helper failure stop capture safely',()=>{
  const {capture,children,signals,errors}=setup();
  capture.start();children[0].emitData('K');assert.equal(errors.length,1);
  assert.equal(capture.running,false);assert.equal(signals.length,0);children[0].emit('close');
  capture.start();children[1].emitData('R');children[1].emit('exit',1);children[1].emit('close');
  assert.equal(errors.length,2);assert.equal(capture.running,false);
  capture.start();children[2].emitData('R?');children[2].emit('close');
  assert.equal(errors.length,3);assert.equal(signals.length,0);
});

test('release channels are explicit and unknown metadata fails closed',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glyph-channel-'));
  const file=path.join(dir,'release-channel.json');
  try{
    assert.equal(releaseChannel(dir),'standalone');
    for(const channel of ['steam','stove']){
      fs.writeFileSync(file,JSON.stringify({channel}));assert.equal(releaseChannel(dir),channel);
    }
    fs.writeFileSync(file,'{"channel":"unknown"}');assert.throws(()=>releaseChannel(dir));
    fs.writeFileSync(file,'broken');assert.throws(()=>releaseChannel(dir));
  }finally{fs.rmSync(file,{force:true});fs.rmdirSync(dir);}
});
