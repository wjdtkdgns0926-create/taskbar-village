'use strict';
const {spawn:spawnChild}=require('node:child_process');

// The helper emits only R (registered) and K (one keyboard release). No key data.
function createRawInputSignal(executable, onRelease, onError, launch=spawnChild, timeoutMs=5000){
  let active=null;
  function stopState(state){
    if(!state) return;
    if(active===state) active=null;
    clearTimeout(state.readyTimer);
    state.child.stdin?.end();
    const timer=setTimeout(()=>{try {state.child.kill();} catch {}},1000);
    timer.unref();
    state.child.once('close',()=>clearTimeout(timer));
  }
  function fail(state){
    if(active!==state) return;
    stopState(state);
    onError();
  }
  return {
    get running(){return !!active;},
    start(){
      if(active) return;
      const child=launch(executable,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
      const state={child,ready:false,readyTimer:null};
      active=state;
      child.stdin.on('error',()=>fail(state));
      child.stdout.on('error',()=>fail(state));
      child.once('error',()=>fail(state));
      child.once('exit',()=>fail(state));
      child.stdout.on('data',data=>{
        if(active!==state) return;
        for(const byte of data){
          if(active!==state) return;
          if(byte===82 && !state.ready){state.ready=true;clearTimeout(state.readyTimer);}
          else if(byte===75 && state.ready) onRelease();
          else {fail(state);return;}
        }
      });
      state.readyTimer=setTimeout(()=>fail(state),timeoutMs);
      state.readyTimer.unref();
    },
    stop(){stopState(active);}
  };
}
module.exports={createRawInputSignal};
