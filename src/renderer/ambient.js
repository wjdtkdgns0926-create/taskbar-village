(function(){
  'use strict';
  // Local non-musical environmental effects. Allocate nothing until opted in.
  let buses,output;
  let audio,stream,rain,nextCall=0,lastRain;
  function stop(){
    if(audio)audio.close().catch(()=>{});
    streamBuffer=null;seen=new WeakSet();nextHit=nextWork=0;lastAnimal=null;audio=null;buses=null;output=null;lastRain=undefined;nextCall=0;
  }
  function noise(type,freq,volume){
    const buffer=audio.createBuffer(1,audio.sampleRate*3,audio.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    if(!streamBuffer)streamBuffer=buffer;source.buffer=buffer;source.loop=true;
    filter.type=type;filter.frequency.value=freq;
    gain.gain.value=volume;
    source.connect(filter).connect(gain).connect(buses.nature);source.start();
    return gain;
  }
  // Short envelopes keep the impact transient distinct from the outdoor bed.
  function voice(start,length,volume,points,type='sine',pan=0){
    const gain=audio.createGain();
    let source,pitch;
    if(type==='noise'){
      source=audio.createBufferSource();
      source.buffer=streamBuffer;
      const filter=audio.createBiquadFilter();
      filter.type='bandpass';
      source.connect(filter).connect(gain);
      pitch=filter.frequency;
    }else{
      source=audio.createOscillator();
      source.type=type;
      source.connect(gain);
      pitch=source.frequency;
    }
    pitch.setValueAtTime(points[0],start);
    for(let i=1;i<points.length;i++)
      pitch.exponentialRampToValueAtTime(points[i],start+length*i/(points.length-1));
    const peak=start+Math.min(0.018,length*0.09);
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(volume,peak);
    gain.gain.linearRampToValueAtTime(volume*0.64,start+length*(length>0.35?0.61:0.26));
    gain.gain.exponentialRampToValueAtTime(0.0001,start+length);
    if(audio.createStereoPanner){
      const p=audio.createStereoPanner();
      p.pan.value=pan;
      gain.connect(p).connect(output);
    }else gain.connect(output);
    if(type==='noise')source.start(start,Math.random());
    else source.start(start);
    source.stop(start+length);
  }
  let streamBuffer,seen=new WeakSet(),nextHit=0,nextWork=0,lastAnimal;
  function effects(t,battle,width){
    output=buses.combat;
    let hit;
    for(const event of battle.impacts){
      if(seen.has(event))continue;
      seen.add(event);
      if(!hit||event.kind==='counter')hit=event;
    }
    const pan=x=>Math.max(-0.65,Math.min(0.65,(x/width-0.5)*1.3));
    if(hit&&t>=nextHit){
      nextHit=t+0.115+Math.random()*0.065;
      const side=pan(hit.x),r=0.88+Math.random()*0.24;
      const strike=(length,vol,curve,type)=>voice(t,length,vol,curve.map(f=>f*r),type,side);
      if(hit.kind==='counter'){
        strike(0.085,0.105,[4300,1900],'noise');
        for(const f of [1110,1740,2890])strike(0.23,0.012,[f,f*0.99]);
      }else if(hit.kind==='claw'){
        strike(0.16,0.14,[1100,3200,560],'noise');
        strike(0.13,0.038,[230,83,61],'triangle');
      }else{
        strike(0.18,0.067,[154,79,55]);
        strike(0.12,0.14,[1800,370,230],'noise');
        strike(0.075,0.021,[414,260],'triangle');
      }
    }
    if(!battle.monsters.length&&t>=nextWork){
      const worker=battle.residents.find(r=>!r.moving&&['clear','build','upgrade'].includes(r.activity));
      if(worker){
        output=buses.work;
        nextWork=t+0.55+Math.random()*0.6;
        voice(t,0.085,0.021,[490,255],'triangle',pan(worker.x));
        voice(t,0.09,0.065,[2100,810],'noise',pan(worker.x));
      }
    }
  }
  function animal(t,now,battle,herd,animals,width){
    if(battle?.monsters.length||battle?.phase!=='alive'||now.weather==='shower')return;
    output=buses.animals;
    const night=now.night>0.4;
    const choices=[];
    for(const a of animals){
      if(a.fleeing||a.kind==='bird'&&(night||now.season===3))continue;
      choices.push([a.kind,a.x/width]);
    }
    if(!night)for(const a of herd){
      if(a.fleeing||battle.town.houses<[0,0,2,6][a.id])continue;
      choices.push([['hen','duck','ox','horse'][a.id],a.pos]);
    }
    if(night&&now.season!==3)choices.push(['cricket',Math.random()]);
    const pool=choices.filter(([kind])=>kind!==lastAnimal);
    if(!pool.length)return;
    const [kind,x]=pool[Math.floor(Math.random()*pool.length)];
    lastAnimal=kind;
    const side=Math.min(.62,Math.max(-.62,x-0.5)),rate=.92+Math.random()*.16;
    function call(delay,len,vol,curve,type='triangle'){
      voice(t+delay,len,vol*(night ? 0.52 : 1),curve.map(f=>f*rate),type,side);
    }
    // A changing fundamental, upper harmonics and breath for each animal.
    function throat(delay,len,curve,vol){
      for(const [k,g] of [[1,1],[2,.48],[3,.22],[5,.12]])
        call(delay,len,vol*g,curve.map(f=>f*k),k===1?'triangle':'sine');
      call(delay,len,vol*.75,[1000,1700,650],'noise');
    }
    switch(kind){
      case 'bird':for(let i=0;i<3;i++)call(i*.18,.14,.009,[2100,3600-i*240,1800],'sine');break;
      case 'cricket':for(let i=0;i<5;i++)call(i*.088,.064,.009,[4050,4330,4090],'sine');break;
      case 'cat':throat(0,.73,[395,580,650,620,520,350,310],.022);break;
      case 'dog':for(const d of [0,.29])throat(d,.18,[235,394,175,103],.032);break;
      case 'hen':for(const d of [0,.16,.43])throat(d,.105,[540,740,380],.019);break;
      case 'duck':for(const d of [0,.32])throat(d,.22,[320,385,255,182],.023);break;
      case 'ox':throat(0,1.45,[107,124,143,141,143,135,106,88],.042);break;
      case 'horse':throat(0,.83,[430,820,920,760,860,660,730,530,630,440,490,310],.021);break;
    }
  }
  function update(enabled,now,battle,width,herd,animals,volumes={}){
    if(!enabled||!globalThis.AudioContext){if(audio)stop();return;}
    if(!audio){
      audio=new AudioContext();
      buses={master:audio.createGain()};
      buses.master.connect(audio.destination);
      for(const key of ['nature','animals','combat','work']){
        buses[key]=audio.createGain();
        buses[key].connect(buses.master);
      }
      stream=noise('bandpass',640,0.036);
      rain=noise('lowpass',4900,0);
      const current=audio;audio.resume().catch(()=>{if(current===audio)stop();});
    }
    for(const [key,bus] of Object.entries(buses)){
      const value=(volumes[key]??100)/100;
      if(bus.level!==value){
        if(bus.level===undefined)bus.gain.value=value;
        else bus.gain.setTargetAtTime(value,audio.currentTime,0.025);
        bus.level=value;
      }
    }
    const t=audio.currentTime;
    if(lastRain!==now.weather){
      lastRain=now.weather;
      rain.gain.setTargetAtTime(lastRain==='rain'?0.044:lastRain==='shower'?0.075:0,t,0.5);
    }
    if(battle)effects(t,battle,width);
    if(t<nextCall)return;
    nextCall=t+4+Math.random()*9;
    stream.gain.setTargetAtTime(0.022+Math.random()*0.022,t,1);
    if(battle)animal(t,now,battle,herd,animals,width);
  }
  globalThis.villageAmbient={update,stop};
})();
