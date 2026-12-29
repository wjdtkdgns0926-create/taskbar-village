const test = require('node:test');
const assert = require('node:assert/strict');
const {createBattle} = require('../src/battle');
const config = require('../src/config');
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
  assert.ok(Math.abs(king.x-800)<60);
  b.spawn();
  for(let i=0;i<65;i++) b.step(1/30);
  assert.equal(king.activity,'shelter');
  assert.ok(b.residents.some(r=>r.role==='guard' && r.activity==='defend'));
  for(let i=0;i<600;i++) b.step(1/30);
  assert.equal(b.town.materials,1);
  assert.equal(b.residents[4].activity,'teach');
});
