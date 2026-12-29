'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { overlayBounds, infoBounds } = require('../src/geometry');

test('information window opens centered above the hall in desktop coordinates',()=>{
  const area={x:-1600,y:30,width:1600,height:850};
  const overlay=overlayBounds({bounds:area,workArea:area});
  const bounds=infoBounds(overlay,area,{x:675,y:130});
  assert.equal(bounds.x+bounds.width/2,area.x+675);
  assert.equal(bounds.y+bounds.height,overlay.y+130);
  const small={x:20,y:35,width:300,height:200};
  assert.deepEqual(infoBounds(small,small,{x:0,y:15}),{x:20,y:35,width:300,height:64});
});

test('overlay bottom meets the top edge of the bottom taskbar', () => {
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 };
  const workArea = { x: 0, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(overlayBounds({ bounds, workArea }), { x: 0, y: 732, width: 1920, height: 300 });
});

test('DIP work area coordinates keep the ground at 125% and 150%', () => {
  for (const scale of [1.25, 1.5]) {
    const bounds = { x: 0, y: 0, width: Math.round(1920 / scale), height: Math.round(1080 / scale) };
    const workArea = { ...bounds, height: bounds.height - Math.round(48 / scale) };
    const overlay = overlayBounds({ bounds, workArea, scaleFactor: scale });
    assert.equal(overlay.y + overlay.height, workArea.y + workArea.height);
    assert.equal(overlay.width, workArea.width);
  }
});

test('auto-hidden taskbar uses bottom of display, including a tiny reserved margin', () => {
  const bounds = { x: -1280, y: 50, width: 1280, height: 720 };
  for (const margin of [0, 1, 2]) {
    const workArea = { ...bounds, height: bounds.height - margin };
    assert.equal(overlayBounds({ bounds, workArea }).y + 300, 770);
  }
});

test('small displays do not extend above their work area', () => {
  const bounds = { x: 0, y: 30, width: 400, height: 240 };
  const workArea = { ...bounds, height: 200 };
  assert.deepEqual(overlayBounds({ bounds, workArea }), workArea);
});
