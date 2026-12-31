'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createOverlayOpacity,pointInBounds,createOpacitySettings}=require('../src/overlay-opacity');

function setup(){
  const values=[],waiting=new Map();
  let id=0;
  const controller=createOverlayOpacity(value=>values.push(value),{
    setTimer(callback,ms){ assert.equal(ms,2500); waiting.set(++id,callback); return id; },
    clearTimer(key){ waiting.delete(key); }
  });
  return {controller,values,waiting,expire(){for(const [key,callback] of waiting){waiting.delete(key);callback();}}};
}

test('typing dims village until 2.5 seconds after the last input',()=>{
  const {controller,values,waiting,expire}=setup();
  controller.noteInput();
  const first=[...waiting.keys()][0];
  controller.noteInput();
  assert.equal(waiting.size,1);
  assert.ok(!waiting.has(first));
  assert.deepEqual(values,[0.48]);
  expire();
  assert.deepEqual(values,[0.48,1]);
});

test('cursor hover takes priority and restores typing or idle opacity correctly',()=>{
  const {controller,values,expire}=setup();
  controller.noteInput();
  controller.setPointerInside(true);
  controller.setPointerInside(false);
  controller.setPointerInside(true);
  expire();
  controller.setPointerInside(false);
  assert.deepEqual(values,[0.48,0.28,0.48,0.28,1]);
});

test('manual modes override input and hover, and lifecycle reset clears timer',()=>{
  const {controller,values,waiting}=setup();
  controller.noteInput();
  controller.setMode('translucent');
  controller.noteInput();controller.setPointerInside(true);
  assert.equal(waiting.size,0);
  controller.setMode('solid');
  controller.noteInput();controller.setPointerInside(true);
  controller.setMode('auto');
  controller.noteInput();controller.setPointerInside(true);
  controller.reset();
  assert.equal(waiting.size,0);
  assert.deepEqual(values,[0.48,0.42,1,0.48,0.28,1]);
});

test('pointer bounds work with negative screen coordinates and exclusive edges',()=>{
  const bounds={x:-200,y:700,width:200,height:250};
  assert.equal(pointInBounds({x:-200,y:700},bounds),true);
  assert.equal(pointInBounds({x:-1,y:949},bounds),true);
  assert.equal(pointInBounds({x:0,y:700},bounds),false);
  assert.equal(pointInBounds({x:-1,y:950},bounds),false);
});

test('opacity preference persists separately and invalid values default to auto',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'village-opacity-'));
  try {
    const settings=createOpacitySettings(dir);
    assert.equal(settings.load(),'auto');
    for(const mode of ['translucent','solid','auto']){
      assert.equal(settings.save(mode),true);
      assert.equal(createOpacitySettings(dir).load(),mode);
    }
    assert.equal(settings.save('invalid'),false);
    fs.writeFileSync(path.join(dir,'opacity.json'),'invalid json');
    assert.equal(settings.load(),'auto');
  } finally {
    for(const name of ['opacity.json','opacity.json.tmp']) fs.rmSync(path.join(dir,name),{force:true});
    fs.rmdirSync(dir);
  }
});
