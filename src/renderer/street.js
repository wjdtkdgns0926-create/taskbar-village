(function(){
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  // An alley is the side of a standing building. The walker crosses its
  // silhouette for the last few steps, instead of fading out in the street.
  function alley(battle,x,width,avoid=false){
    let best=null,score=Infinity;
    for(const s of battle.sites){
      if(!s.hp||s.work==='build')continue;
      const center=battle.siteX(s.id);
      const half=s.kind==='hall'?Math.min(59,battle.spacing()*0.79):Math.min(38,battle.spacing()*0.39);
      for(const side of [-1,1]){
        const wall=center+side*half;
        const mouth=wall+side*19;
        if(mouth<12||mouth>width-12)continue;
        const distance=Math.abs(mouth-x);
        const unsafe=avoid&&battle.monsters.some(m=>m.x>=Math.min(x,mouth)-8&&m.x<=Math.max(x,mouth)+8);
        const cost=distance+(distance<26?52:0)+(side*(x-wall)<0?65:0)+(unsafe?width:0);
        if(cost<score){best={wall,side,mouth,site:s.id};score=cost;}
      }
    }
    if(best)return best;
    const side=x<width/2?1:-1,wall=side===1?0:width;
    return {wall,side,mouth:wall+side*19,site:null};
  }
  function createStreet(){
    const actors=new Map(),returnAfter=new Map();
    let last=0,seed,oldWidth=0;
    function update(time,width,battle,jobs){
      const dt=Math.max(0,time-last);
      last=time;
      if(seed!==battle.town.layoutSeed){actors.clear();returnAfter.clear();seed=battle.town.layoutSeed;}
      if(oldWidth&&oldWidth!==width){
        for(const a of actors.values()){
          a.x*=width/oldWidth;a.workX*=width/oldWidth;
          a.door=alley(battle,a.x,width);
        }
      }
      oldWidth=width;
      const wanted=new Map();
      const danger=115+Math.min(185,battle.monsters.length*10);
      for(const job of jobs){
        const actor=actors.get(job.key);
        const from=actor?.x??alley(battle,job.x,width).mouth;
        if(battle.monsters.some(m=>m.x>=Math.min(from,job.x)-danger&&m.x<=Math.max(from,job.x)+danger)){
          const pause=1.3+(job.key.charCodeAt(job.key.length-1)%9)*0.31;
          returnAfter.set(job.key,time+pause);
          if(actor)actor.alarmed=true;
          continue;
        }
        if(time<(returnAfter.get(job.key)||0))continue;
        wanted.set(job.key,job);
        if(actors.has(job.key))continue;
        const door=alley(battle,job.x,width);
        const check=returnAfter.delete(job.key)?0.84:0;
        actors.set(job.key,{...job,door,check,workX:job.x,x:door.mouth,dir:door.side,
          phase:'exit',depth:0,setup:0,steps:0,age:0,delay:job.delay||0});
      }
      for(const [key,a] of actors){
        const job=wanted.get(key),alarm=a.alarmed||battle.phase!=='alive';
        if(a.delay>0){
          if(!job)actors.delete(key);
          a.delay=Math.max(0,a.delay-dt);continue;
        }
        const speed=alarm?118:(a.speed||54);
        function walk(to,rate=speed){
          const dx=to-a.x,step=Math.min(Math.abs(dx),dt*rate);
          if(step>0.001){a.dir=Math.sign(dx);a.steps+=step;a.x+=step*a.dir;}
          return Math.abs(to-a.x)<0.01;
        }
        function leave(){
          a.door=alley(battle,a.x,width,alarm);
          a.phase='return';
        }
        if(!job&&a.phase!=='enter'&&a.phase!=='return'&&a.phase!=='pack'){
          if(a.phase==='exit')a.phase='enter';
          else if(a.setup>0)a.phase='pack';
          else leave();
        }
        if(a.phase==='exit'||a.phase==='enter'){
          const out=a.phase==='exit';
          a.depth=clamp(a.depth+(out?1:-1)*dt/(alarm?0.44:0.93),0,1);
          a.dir=out?a.door.side:-a.door.side;
          a.x=a.door.wall+a.door.side*(38*a.depth-19);
          a.steps+=dt*39;
          if(!out&&!a.depth)actors.delete(key);
          if(out&&a.depth===1)a.phase=a.check?'look':'walk';
        }else if(a.phase==='look'){
          a.check-=dt;
          a.dir=a.check>0.42?-a.door.side:a.door.side;
          if(a.check<=0)a.phase='walk';
        }else if(a.phase==='walk'){
          if(walk(a.workX))a.phase='setup';
        }else if(a.phase==='setup'){
          a.setup=clamp(a.setup+dt/(a.duration||0.55),0,1);
          if(a.setup===1)a.phase='work';
        }else if(a.phase==='work'){
          a.age+=dt;
          if(job.mobile)walk(job.x,job.pace||24);
          if(a.key==='water'&&a.age>=2){a.filled=true;leave();}
        }else if(a.phase==='pack'){
          a.setup=clamp(a.setup-dt/(alarm?0.32:a.duration||0.55),0,1);
          if(!a.setup)leave();
        }else if(a.phase==='return'){
          if(a.door.site!==null&&!battle.sites.some(s=>s.id===a.door.site&&s.hp))leave();
          if(walk(a.door.mouth))a.phase='enter';
        }
      }
      return actors;
    }
    return {actors,update};
  }
  const api={createStreet,alley};
  if(typeof module!=='undefined')module.exports=api;else globalThis.villageStreet=api;
})();
