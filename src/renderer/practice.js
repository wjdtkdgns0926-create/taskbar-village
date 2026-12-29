'use strict';
// Only committed text from this visible field. No keyboard hook or input history.
function bindPractice(field, emit) {
  let composing=false;
  function commit() {
    const value=field.value;
    field.value='';
    for(const char of value) if (/^[^\s\p{C}]$/u.test(char)) emit(char);
  }
  field.addEventListener('compositionstart',()=>{ composing=true; });
  field.addEventListener('compositionend',()=>{ composing=false; commit(); });
  field.addEventListener('input',event=>{
    if(!composing && !event.isComposing) commit();
  });
  for(const name of ['paste','drop']) field.addEventListener(name,event=>event.preventDefault());
}
if(typeof module!=='undefined') module.exports={bindPractice};
else bindPractice(document.getElementById('letters'),window.practice.letter);
