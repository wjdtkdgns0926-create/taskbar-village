(function(){
  'use strict';
  // Local soundtrack files only. Separate from the procedural village SFX buses.
  const tracks=Object.freeze({
    village:Object.freeze({key:'bgm_village',file:'music/village-theme-loop.wav'}),
    seasons:Object.freeze({key:'bgm_seasons',file:'music/seasons-walk-loop.wav'}),
    screen:Object.freeze({key:'bgm_screen',file:'music/beyond-the-screen-loop.wav'})
  });
  const levels=Object.freeze([0,25,50,75,100]);
  function normalize(value={}){
    if(!value||typeof value!=='object')value={};
    return {bgmEnabled:value.bgmEnabled===true,
      bgmTrack:Object.hasOwn(tracks,value.bgmTrack)?value.bgmTrack:'village',
      bgmVolume:levels.includes(value.bgmVolume)?value.bgmVolume:25};
  }
  function createPlayer(makeAudio=()=>new Audio()){
    let audio=null,track=null,desired=false,playFailed=false,request=0;
    function dispose(){
      request++;if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null;}
      desired=false;playFailed=false;track=null;
    }
    function update(active,settings){
      const options=normalize(settings);
      const shouldPlay=!!active&&options.bgmEnabled&&options.bgmVolume>0;
      if(track!==options.bgmTrack){
        if(audio)dispose();
        track=options.bgmTrack;
      }
      if(!shouldPlay){
        if(desired){desired=false;request++;audio?.pause();playFailed=false;}
        return;
      }
      if(!audio){
        audio=makeAudio();audio.preload='auto';audio.loop=true;audio.src=tracks[track].file;
      }
      // Music has a deliberately lower ceiling than sound effects during work.
      const value=options.bgmVolume/100*.65;
      if(audio.volume!==value)audio.volume=value;
      if(desired)return;
      desired=true;playFailed=false;const selected=audio,serial=++request;
      Promise.resolve(selected.play()).then(()=>{
        if(selected!==audio||!desired)selected.pause();
      }).catch(()=>{if(serial===request&&selected===audio)playFailed=true;});
    }
    return {update,stop:()=>{if(desired){desired=false;request++;audio?.pause();playFailed=false;}},dispose,
      state:()=>({track,desired,paused:audio?.paused??true,volume:audio?.volume??0,loop:audio?.loop??false,ready:audio?.readyState??0,position:audio?.currentTime??0,failed:playFailed})};
  }
  const api={tracks,levels,normalize,createPlayer};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else globalThis.villageBgm=api;
})();
