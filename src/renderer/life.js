(function(){
  'use strict';
  const safety=typeof module!=='undefined'?require('../refuge'):globalThis.villageRefuge;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  const lunar=new Intl.DateTimeFormat('en-u-ca-dangi',{month:'numeric',day:'numeric'});
  function calendar(date){
    const month=date.getMonth(),day=date.getDate();
    const season=Math.floor(((month+10)%12)/3);
    const lunarDay=lunar.resolvedOptions().calendar==='dangi'?lunar.format(date):'';
    const holiday=({'1/1':'seollal','5/5':'dano','8/15':'chuseok'})[lunarDay]||'';
    const serial=Date.UTC(date.getFullYear(),month,day)/86400000;
    return {season,holiday,market:serial%5===0,serial,
      hour:date.getHours()+date.getMinutes()/60,
      progress:((month+10)%3+(day-1)/new Date(date.getFullYear(),month+1,0).getDate())/3};
  }
  function accelerated(seconds){
    const season=Math.floor(seconds/120)%4,part=seconds%120;
    const day=Math.floor(seconds/40);
    return {season,serial:day,progress:part/120,hour:(9+part*0.6)%24,
      market:day%5===0,holiday:part>=40&&part<80?['','dano','chuseok','seollal'][season]:''};
  }
  function weather(s,slot){
    let n=Math.imul(slot^0x4a3bed,0x45d9f3b);
    n=Math.imul(n^(n>>>16),0x45d9f3b);
    const roll=((n^(n>>>16))>>>0)%100;
    if(roll<12)return 'fog';
    if(s===3)return roll<24?'blizzard':roll<47?'snow':'clear';
    return s===1&&roll<30?'shower':roll<42?'rain':'clear';
  }
  // Independent clock and ambient actors. Never advance the economy from wall time.
  function createLife(){
    let realtime=true,elapsed=0,fast=0,minute=-1,today,override=null,snow=0;
    const herd=[0,1,2,3].map(id=>({id,pos:0.12+id*0.24,dir:id%2?-1:1}));
    const street=(typeof module!=='undefined'?require('./street'):globalThis.villageStreet).createStreet();
    function sample(date=new Date()){
      if(!realtime)return accelerated(fast);
      const key=Math.floor(date.getTime()/60000);
      if(minute!==key){minute=key;today=calendar(date);}
      return today;
    }
    function state(date){
      const now=sample(date);
      const night=clamp(Math.max(7-now.hour,now.hour-17)/2,0,1);
      const slot=realtime?now.serial*144+Math.floor(now.hour*6):Math.floor(fast/14);
      return {...now,night,weather:override||weather(now.season,slot)};
    }
    function advance(dt,width,battle){
      elapsed+=dt;
      if(!realtime)fast+=dt;
      const now=state();
      const rate=now.weather==='blizzard'?0.19:now.weather==='snow'?0.085:now.season===3?-0.012:-0.16;
      snow=clamp(snow+dt*rate,0,1);
      for(const a of herd){
        const edge=Math.min(width/2,24),x=clamp(a.pos*width,edge,width-edge);
        const gap=safety.refuge(x,battle.monsters,width,edge,140);
        a.fleeing=gap.distance<(a.fleeing?165:110);
        let dx;
        if(a.fleeing){
          const goal=safety.steady(a,x,gap.target,dt);
          dx=clamp(goal-x,-57*dt,57*dt);
          if(dx)a.dir=Math.sign(dx);
        }else if(now.night>0.45&&a.id>=2&&battle.sites?.some(s=>s.hp)){
          safety.reset(a);
          const home=battle.sites.find(s=>s.id===a.home&&s.hp)||
            battle.sites.filter(s=>s.hp).reduce((best,s)=>!best||Math.abs(battle.siteX(s.id)-x)<Math.abs(battle.siteX(best.id)-x)?s:best,null);
          a.home=home.id;
          const goal=clamp(battle.siteX(home.id)+(a.id===2?-1:1)*battle.spacing()*0.44,edge,width-edge);
          dx=clamp(goal-x,-29*dt,29*dt);
          if(dx)a.dir=Math.sign(dx);
        }else{
          a.home=null;
          safety.reset(a);
          if(x<=edge||x>=width-edge)a.dir=x<=edge?1:-1;
          dx=Math.sin(elapsed*0.7+a.id*3)<-0.4?0:a.dir*(10+a.id*2)*dt;
        }
        const next=clamp(x+dx,edge,width-edge);
        a.pos=next/Math.max(1,width);
        a.step=(a.step||0)+Math.abs(next-x)/5;
        a.moving=Math.abs(next-x)>0.01;
      }
    }
    return {state,advance,herd,street,get snow(){return snow;},get time(){return elapsed;},get realtime(){return realtime;},
      configure(real,sky){realtime=real;override=real?sky:null;minute=-1;},
      preview(season,part=0,sky=null){realtime=false;fast=season*120+part;override=sky;}};
  }

  const bottoms=[272,268,266,271,607,604,603,604,916,916,920,922,1235,1240,1227,1216];
  const sizes=[20,21,37,41,31,36,38,37,36,36,53,41,55,40,42,42];
  function paint(ctx,atlas,life,now,width,height,battle,fixtures,workAtlas,drawBuildings){
    const t=life.time,night=now.night,peace=battle.phase==='alive';
    const safe=x=>clamp(x,Math.min(26,width/2),Math.max(width/2,width-26));
    function sprite(id,x,dir=1,bob=0,angle=0){
      if(!atlas?.naturalWidth)return;
      const col=id%4,row=Math.floor(id/4),scale=sizes[id]/300;
      const sx=[0,314,625,939][col],sy=[0,313,625,940][row];
      const sw=[314,311,314,315][col],sh=[313,312,315,314][row];
      ctx.save();ctx.translate(x,height-1-bob);ctx.scale(dir,1);
      if(angle)ctx.rotate(angle);
      ctx.drawImage(atlas,sx,sy,sw,sh,-sw*scale/2,(sy-bottoms[id])*scale,sw*scale,sh*scale);
      ctx.restore();
    }
    function work(id,x,dir,bob,angle,size){
      if(!workAtlas?.naturalWidth)return;
      const col=id%4,row=Math.floor(id/4);
      const sx=[0,316,627,938][col],sy=[0,335,640,986][row];
      const sw=[316,311,311,316][col],sh=[334,302,321,218][row];
      const bottom=[317,322,326,321,629,630,628,630,949,945,946,946,1177,1177,1177,1177][id];
      const scale=size/300;
      ctx.save();ctx.translate(x,height-1-bob);ctx.scale(dir,1);
      if(angle)ctx.rotate(angle);
      ctx.drawImage(workAtlas,sx,sy,sw,sh,-sw*scale/2,(sy-bottom)*scale,sw*scale,sh*scale);
      ctx.restore();
    }
    function glow(x,y,r){
      const g=ctx.createRadialGradient(x,y,1,x,y,r);
      g.addColorStop(0,'rgba(255,231,144,0.97)');g.addColorStop(0.33,'rgba(255,166,59,0.5)');g.addColorStop(1,'rgba(255,140,55,0)');
      ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    const farm=fixtures.farm??safe(fixtures.creek.x<width/2?width*0.79:width*0.21);
    const season=now.season;
    // The field is permanent terrain. Only the people follow a work shift.
    ctx.save();
    // Foreshorten the whole plot, including the swaying rice, at ground level.
    ctx.translate(farm,height-5);
    ctx.scale((fixtures.farmSize??82)/82,0.39);
    ctx.translate(-farm,1-height);
    ctx.globalAlpha=1;
    const blend=clamp((now.progress-0.93)/0.07,0,1);
    work(12+season,farm,1,0,0,82);
    if(blend>0){
      ctx.globalAlpha*=blend;
      work(12+(season+1)%4,farm,1,0,0,82);
    }
    if(season!==3){
      const growth=season===0?now.progress*0.45:season===1?0.45+now.progress*0.55:1;
      ctx.globalAlpha=1-blend;
      for(let i=-10;i<=10;i++){
        if(season===2&&i<now.progress*21-10)continue;
        const x=farm+2.3*i,y=height-4,tip=x+2*Math.sin(t+i);
        ctx.strokeStyle=season===2?'#bc8834':'#63804b';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tip,y-4-growth*(11+i%3));ctx.stroke();
        if(season===2){ctx.fillStyle='#edbc51';ctx.fillRect(tip-1,y-17-i%3,2,5);}
      }
    }
    ctx.restore();

    // Buildings occlude the field. Night shading applies once to all terrain.
    drawBuildings?.();
    if(night>0){
      ctx.save();ctx.globalAlpha=night;
      for(const site of battle.sites){
        if(!site.hp||site.work==='build')continue;
        const offset=((site.id*7+(battle.town.layoutSeed||0))%13)/13;
        ctx.globalAlpha=clamp((night-0.06-0.64*offset)/0.27,0,1);
        const x=battle.siteX(site.id),hall=site.kind==='hall';
        const size=Math.min(battle.spacing()*(hall?1.9:0.93),hall?135:85);
        for(const side of [-1,1]){
          const px=x+side*size*0.24,py=height-size*0.24;
          glow(px,py,size*(0.17+0.01*Math.sin(t*3+x)));
          ctx.fillStyle='#ffdc85';ctx.fillRect(px-1.5,py-2,3,4);
        }
      }
      ctx.restore();
    }
    // Draw all passers-by above both seasonal field layers and the rice.
    for(const a of life.herd){
      if(a.id>=2&&battle.town.houses<(a.id===2?2:6))continue;
      sprite(a.id,a.pos*width,a.dir,a.moving?Math.abs(Math.sin(a.step))*1.2:0);
    }
    const jobs=[];
    function add(key,x,options={}){jobs.push({key,x:safe(x),...options});}
    if(peace&&night>=0.58){
      add('patrol',width/2+(width/2-30)*Math.sin(t*33/width),{mobile:true,pace:30});
    }
    if(peace&&night<0.58){
      if(season!==3)add('farm',farm-14,{delay:0.32});
      const chores=['wash','fish','water','wood'];
      // Rotate in order. A long walk can extend a shift but never skip the next one.
      if(!life.shift||life.shift.seed!==battle.town.layoutSeed)
        life.shift={seed:battle.town.layoutSeed,index:0,end:t+16};
      const shift=life.shift,worker=life.street.actors.get(chores[shift.index]);
      const busy=worker&&!worker.alarmed&&worker.age<5&&!['pack','enter','return'].includes(worker.phase);
      if(t>=shift.end&&!busy){
        shift.index=(shift.index+1)%chores.length;
        shift.end=t+16;
      }
      const segment=shift.index;
      if(segment===0)add('wash',fixtures.creek.x-12);
      if(segment===1)add('fish',fixtures.creek.x+8);
      if(segment===2)add('water',fixtures.well.x+(fixtures.well.x<width/2?19:-19),{speed:39});
      if(segment===3)add('wood',battle.center()+70);
      if(now.market&&night<0.48&&now.weather!=='rain'&&now.weather!=='shower'){
        const market=battle.sites.find(s=>s.kind==='market'&&s.hp);
        const x=market?battle.siteX(market.id):battle.center();
        add('stall',x+(x<width/2?55:-55),{duration:2.6});
      }
      if(now.holiday==='seollal'&&night<0.5)add('bows',battle.center()-40);
      const music=['chuseok','dano'].includes(now.holiday);
      if(music&&night<0.42){
        const step=Math.min(38,width/5);
        for(let i=0;i<4;i++){
          add('music'+i,width/2+step*(i-1.5)+Math.sin(t/9)*width*0.14,
            {mobile:true,pace:25,delay:i*0.45,instrument:i});
        }
      }
      if(!now.holiday&&battle.town.houses>=3&&t%100>72&&night<0.5){
        const x=width*0.2+(t%100-72)*width*0.6/28;
        add('wedding',x,{mobile:true,pace:38});
        add('music0',x+52,{mobile:true,pace:38,instrument:0});
      }
      if((now.holiday==='dano'||now.holiday==='seollal'||t%80<22)&&night<0.38)
        add('kite',width*0.32+Math.sin(t/7)*70,{mobile:true,pace:22});
    }
    const people=life.street.update(t,width,battle,jobs);
    for(const a of people.values()){
      if(a.delay>0||!a.depth)continue;
      const {x,dir,phase,setup,key}=a;
      const working=phase==='work';
      const walking=phase==='exit'||phase==='enter'||phase==='walk'||phase==='return'||phase==='look';
      const bob=Math.abs(Math.sin(a.steps*0.17))*1.55;
      const sway=Math.sin(a.steps*0.17)*0.048;
      ctx.save();
      if(a.depth<1){
        // Occlude the body from the side as it passes behind the wall.
        const {wall,side}=a.door;
        ctx.beginPath();ctx.rect(side>0?wall:0,0,side>0?width-wall:wall,height);ctx.clip();
        ctx.translate(x,height-8*(1-a.depth));
        const scale=0.58+0.42*a.depth;
        ctx.scale(scale,scale);ctx.translate(-x,-height);
      }
      if(key==='stall'){
        // Unpack the basket, unfold the boards, then raise the canopy.
        if(working)sprite(10,x,1,0,Math.sin(t*1.8)*0.012);
        else if(walking)work(0,x,dir,bob,sway,38);
        else{
          const stage=Math.min(3,Math.floor(setup*3)+1);
          work(stage,x,1,0,Math.sin(setup*6*Math.PI)*0.035,[0,37,47,52][stage]);
        }
      }else if(key==='patrol'){
        if(Math.sin(a.steps*0.17)>0)work(10,x,dir,bob,sway,40);
        else sprite(11,x,dir,bob,sway);
        glow(x+dir*13,height-34-bob,14+Math.sin(t*12)*2);
      }else if(key==='water'){
        if(working||(!walking&&setup>0.45))work(8,x,dir,0,0.09*Math.sin(a.age*4),33);
        else if(a.filled)sprite(6,x,dir,bob,sway);
        else work(9,x,dir,bob,sway,38);
      }else if(key==='wedding')sprite(12,x,dir,bob,0.35*sway);
      else if(key==='kite')sprite(14,x,dir,bob,sway);
      else if(a.instrument!==undefined){
        const i=a.instrument,bounce=walking?bob:Math.abs(Math.sin(t*6+i))*2;
        if(walking&&Math.sin(a.steps*0.17)>0)work(11,x,dir,bounce,sway,39);
        else sprite(13,x,dir,bounce,walking?sway:0.07*Math.sin(t*6+i));
        if(i!==0){
          const cx=x+dir*5,cy=height-14-bounce,r=[0,7,7.5,4.5][i];
          ctx.beginPath();ctx.ellipse(cx,cy,r,r,0,0,Math.PI*2);
          ctx.fillStyle=i===1?'#ecd4ad':'#d8a343';ctx.fill();
          ctx.strokeStyle=i===1?'#873b28':'#826127';ctx.lineWidth=1.6;ctx.stroke();
          ctx.beginPath();ctx.moveTo(cx-8,cy-6);ctx.lineTo(cx+Math.sin(t*11+i)*4,cy);ctx.stroke();
        }
      }else if(key==='bows')sprite(15,x,dir,bob,0.04*Math.sin(t*2));
      else{
        const travel={wash:4,fish:5,wood:6,farm:7}[key];
        const task={wash:4,fish:5,wood:7,farm:season===2?9:8}[key];
        if(walking||setup<0.52)work(travel,x,dir,bob,walking?sway:dir*setup*0.24,38);
        else sprite(task,x,key==='fish'?-1:1,0,(key==='wood'?0.12:0.045)*Math.sin(t*3));
      }
      ctx.restore();
    }
  }
  // Stable per-particle variation, independent of frame rate and battle RNG.
  function fraction(x){return x-Math.floor(x);}
  function randomUnit(n){
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return ((n^(n>>>16))>>>0)/4294967296;
  }
  const drops=Array.from({length:420},(_,i)=>{
    const seed=11*i+1;
    return {seed,depth:randomUnit(seed),phase:randomUnit(seed+1),speed:randomUnit(seed+2),
      size:randomUnit(seed+3),sway:randomUnit(seed+4),height:randomUnit(seed+5)};
  });
  function precipitation(ctx,weather,width,height,t,behind,opacity){
    const snow=weather==='snow'||weather==='blizzard';
    const heavy=weather==='shower'||weather==='blizzard';
    const count=Math.min(drops.length,Math.ceil(width/(heavy?6:snow?12:10)));
    const wind=snow?(heavy?47:5):(heavy?48:18);
    // Integrate the shared gust so a drop follows the same slope as its trail.
    const drift=time=>wind*(time-0.74*Math.cos(time*0.81)-0.12*Math.cos(time*2.1));
    const pulse=0.88+0.08*Math.sin(t*0.93)+0.04*Math.sin(t*2.5);
    ctx.lineCap='round';
    for(let i=0;i<count;i++){
      const p=drops[i],z=p.depth;
      if((z<0.58)!==behind)continue;
      const range=Math.min(height-1,132+p.height*96);
      const speed=snow?(heavy?32:13)+(heavy?42:20)*z+9*p.speed:
        (heavy?225:155)+105*z+54*p.speed;
      const duration=range/speed;
      const cycle=t/duration+p.phase,age=fraction(cycle)*duration;
      const y=height-1-range+age*speed;
      const origin=randomUnit(p.seed+Math.imul(Math.floor(cycle),7919));
      const air=0.65+0.55*z;
      const lateral=drift(t)-drift(t-age);
      const flutter=snow?(5+9*p.sway)*Math.sin(t*(0.75+p.speed)+p.phase*17):0;
      const x=fraction(origin+(lateral*air+flutter)/width)*width;
      const fade=clamp(age*speed/48,0,1);
      const alpha=opacity*fade*pulse*(0.18+0.49*z)*(0.65+0.35*p.size);
      if(snow){
        const radius=0.48+z*0.92+p.size*0.52;
        ctx.globalAlpha=alpha*clamp((height-y)/10,0,1)*(0.87+0.13*Math.sin(t*2+p.phase*12));
        ctx.fillStyle='#fffdf5';
        ctx.beginPath();ctx.ellipse(x,y,radius,radius*0.88,t*0.6+p.phase*6,0,Math.PI*2);ctx.fill();
      }else{
        const trail=(0.016+0.019*p.size)*(heavy?1.15:1);
        ctx.globalAlpha=alpha*(heavy?0.87:0.72);
        ctx.strokeStyle=behind?'#9fb9c9':'#c5dfec';
        ctx.lineWidth=0.48+0.61*z;
        ctx.beginPath();ctx.moveTo(x-(drift(t)-drift(t-trail))*air,y-speed*trail);
        ctx.lineTo(x,y);ctx.stroke();
        if(!behind&&p.size>0.58&&age<0.105){
          // The preceding drop landed here, before this one respawned.
          const prev=randomUnit(p.seed+Math.imul(Math.floor(cycle)-1,7919));
          const hit=fraction(prev+(drift(t-age)-drift(t-age-duration))*air/width)*width;
          const u=age/0.105;
          ctx.globalAlpha=opacity*0.42*(1-u);
          ctx.beginPath();ctx.ellipse(hit,height-2,1+3*u,0.5+u*0.4,0,0,Math.PI*2);ctx.stroke();
        }
      }
    }
  }
  function sky(ctx,weather,width,height,t,behind=false,opacity=1){
    if(weather==='clear'||width<1||height<2||opacity<=0)return;
    ctx.save();
    if(weather==='fog'&&!behind){
      ctx.globalAlpha=opacity;
      for(let i=0;i<8;i++){
        const x=((i*0.14+t*0.012)%1.4-0.2)*width;
        ctx.save();ctx.translate(x,height-32-i%3*18);ctx.scale(1,0.23);
        const gradient=ctx.createRadialGradient(0,0,0,0,0,180);
        gradient.addColorStop(0,'rgba(207,222,222,0.28)');gradient.addColorStop(1,'rgba(207,222,222,0)');
        ctx.fillStyle=gradient;ctx.fillRect(-180,-180,360,360);ctx.restore();
      }
    }else if(weather!=='fog')precipitation(ctx,weather,width,height,t,behind,opacity);
    ctx.restore();
  }
  function createSky(){
    let previous=null,current=null,start=0;
    return {
      get raining(){return [current,previous].some(w=>w==='rain'||w==='shower');},
      draw(ctx,weather,width,height,t,behind){
        if(current!==weather){previous=current;current=weather;start=t;}
        const u=clamp((t-start)/2.4,0,1),mix=u*u*(3-2*u);
        if(mix===1)previous=null;
        if(previous)sky(ctx,previous,width,height,t,behind,1-mix);
        sky(ctx,current,width,height,t,behind,previous?mix:1);
      }
    };
  }
  const api={createLife,createSky,calendar,accelerated,weather,paint,sky};
  if(typeof module!=='undefined')module.exports=api;else globalThis.villageLife=api;
})();
