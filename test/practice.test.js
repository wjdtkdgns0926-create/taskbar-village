const test = require('node:test');
const assert = require('node:assert/strict');
const {bindPractice} = require('../src/renderer/practice');
test('practice field emits only completed text, clears it and blocks paste',()=>{
  const field=new EventTarget(), letters=[];
  bindPractice(field,c=>letters.push(c));
  const fire=name=>field.dispatchEvent(new Event(name,{cancelable:true}));
  fire('compositionstart');
  field.value='ㅎ'; fire('input');
  field.value='한'; fire('input');
  assert.deepEqual(letters,[]);
  fire('compositionend'); fire('input');
  field.value='X'; fire('input');
  assert.deepEqual(letters,['한','X']);
  assert.equal(field.value,'');
  assert.equal(fire('paste'),false);
});
