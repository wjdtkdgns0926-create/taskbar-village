(function () {
  'use strict';
  const safety=typeof module!=='undefined'?require('../refuge'):globalThis.villageRefuge;
  const SEASONS=['spring','summer','autumn','winter'];
  const SEASON_SECONDS=120;
  // Bounds of the original watercolor atlas (1261 × 1247). Trim the
  // transparent row padding so paws, trunks and the well touch the ground.
  const clips=[
    [0,0,315,302],[315,0,315,302],[630,0,315,302],[945,5,316,297],
    [0,315,315,298],[315,315,315,298],[630,315,315,298],[945,319,316,294],
    [0,675,315,207],[315,640,315,242],[630,645,315,239],[945,694,316,187],
    [15,942,281,294],[337,1000,250,186],[661,992,263,198],[993,952,240,233]
  ];
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  // Remove the pale paper wash baked into the tree sprites once at load.
  // In the winter column, snow is brighter and more opaque than the wash.
  function cleanScenery(data,width) {
    const ramp=(value,start,span)=>clamp((value-start)/span,0,1);
    for(let i=0;i<data.length;i+=4){
      const alpha=data[i+3];
      if(!alpha) continue;
      let coverage=ramp(alpha,42,48);
      if(i<4*width*613){
        const x=(i/4)%width;
        const low=Math.min(data[i],data[i+1],data[i+2]);
        const chroma=Math.max(data[i],data[i+1],data[i+2])-low;
        const autumn=x>=630 && x<945;
        const ink=autumn ? Math.max(ramp(164-low,0,64),ramp(chroma,75,45))
                         : Math.max(ramp(196-low,0,52),ramp(chroma,32,35));
        const snow=x>=945 ? ramp(low,211,22)*ramp(alpha,197,33) : 0;
        const petals=x<315 && i<4*width*302
          ? ramp(alpha,196,42)*Math.max(ramp(data[i]-data[i+1],7,14),ramp(low,221,18)) : 0;
        coverage*=Math.max(ink,snow,petals);
      }
      data[i+3]=Math.round(alpha*coverage);
    }
  }
  function seeded(seed) {
    return ()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
  }
  // Scenery owns its own random stream and clock. It never consumes the
  // simulation's RNG, changes a building lot, or adds combat entities.
  function createScenery({fallSeconds=2,maxHouses=12}={}) {
    let seed=null, width=1, clock=0, motion=0, roll=seeded(0), trees=[], plants=[], animals=[], particles=[], fixtures=null;
    let children=[],playRoll,leader=0,rest=0;
    function sync(layoutSeed,newWidth) {
      newWidth=Math.max(1,newWidth);
      if(seed===layoutSeed && width===newWidth) return;
      const changed=seed!==layoutSeed;
      const oldWidth=width;
      seed=layoutSeed; width=newWidth;fixtures=null;
      const r=seeded((seed^0x47d7e45b)>>>0);
      const treeCount=clamp(Math.round(width/150),2,14);
      trees=Array.from({length:treeCount},(_,i)=>({
        x:(i+0.22+r()*0.56)*width/treeCount, type:i%2,
        size:100+r()*43, lean:r()<0.5?-1:1
      }));
      const plantCount=clamp(Math.round(width/55),3,35);
      plants=Array.from({length:plantCount},(_,i)=>({x:(i+0.2+r()*0.6)*width/plantCount,size:13+r()*12,direction:r()<0.5?-1:1}));
      particles=Array.from({length:clamp(Math.round(width/85),5,26)},()=>({x:r()*width,y:r(),drift:5+r()*12,rate:0.08+r()*0.1,phase:r()*6.28}));
      if(changed) {
        playRoll=seeded(seed^0x523a616b);
        leader=0;rest=0;
        const start=width*(0.2+playRoll()*0.6);
        children=[0,1].map(id=>({id,x:start+(id?16:-16),direction:id?-1:1,
          phase:id*1.6,moving:false,fleeing:false,target:null}));
        roll=seeded((seed^0x739b319a)>>>0);
        animals=[{kind:'cat',x:width*(0.18+roll()*0.2),speed:17,size:26},{kind:'dog',x:width*(0.60+roll()*0.22),speed:25,size:30},
          {kind:'bird',x:width*roll(),speed:35,size:23,altitude:100+roll()*30},{kind:'bird',x:width*roll(),speed:43,size:20,altitude:140+roll()*26}];
        for(const a of animals) Object.assign(a,{direction:roll()<0.5?-1:1,phase:roll()*6.28,pause:roll()*2,target:null,moving:false,fleeing:false});
      } else {
        for(const a of animals){ a.x=clamp(a.x*width/oldWidth,0,width); if(a.target!==null) a.target=clamp(a.target*width/oldWidth,0,width); }
      }
      const margin=Math.min(14,width/2);
      for(const child of children){
        child.x=clamp(changed?child.x:child.x*width/oldWidth,margin,width-margin);
        child.target=null;
      }
    }
    function runTo(child,target,speed,dt){
      const dx=target-child.x, step=Math.min(Math.abs(dx),speed*dt);
      child.moving=step>0.01;
      if(child.moving){
        child.direction=Math.sign(dx);
        child.x+=child.direction*step;
        child.phase+=step*0.18;
      }
    }
    function play(dt,battle,night){
      const edge=Math.min(14,width/2),right=width-edge;
      if(night>0.38||children.some(c=>c.inside>0)){
        for(const child of children){
          const home=battle.sites.find(s=>s.id===child.home&&s.hp)||
            battle.sites.filter(s=>s.hp).reduce((best,s)=>!best||Math.abs(battle.siteX(s.id)-child.x)<Math.abs(battle.siteX(best.id)-child.x)?s:best,null);
          if(!home){child.inside=0;child.home=null;continue;}
          child.home=home.id;
          const door=clamp(battle.siteX(home.id)+(child.id?7:-7),edge,right);
          child.target=null;
          child.fleeing=battle.monsters.length>0;
          if(night>0.38||child.fleeing&&child.inside===1){
            const blocked=child.fleeing&&!child.inside&&battle.monsters.some(m=>
              m.x>=Math.min(child.x,door)-12&&m.x<=Math.max(child.x,door)+12);
            if(blocked){
              const safe=safety.refuge(child.x,battle.monsters,width,edge,145);
              runTo(child,safety.steady(child,child.x,safe.target,dt),135,dt);
              continue;
            }
            runTo(child,door,child.fleeing?135:68,dt);
            if(Math.abs(child.x-door)<0.05)child.inside=Math.min(1,(child.inside||0)+dt*1.9);
          }else{
            child.inside=Math.max(0,(child.inside||0)-dt*1.8);
            child.home=null;
          }
        }
        if(children.some(c=>c.home!=null||c.inside>0))return;
      }
      const first=children[0].x<=children[1].x?0:1;
      if(battle.phase==='ruin'||battle.monsters.length){
        rest=0;
        for(const child of children){
          if(!child.fleeing)child.dash=0.38;
          child.fleeing=true;child.target=null;
          // Include falling monsters. Stay in the gap between threats instead
          // of repeatedly reversing or running through one to reach the other.
          let leftThreat=-Infinity,rightThreat=Infinity;
          for(const m of battle.monsters){
            if(m.x<child.x || (m.x===child.x && child.x<width/2)) leftThreat=Math.max(leftThreat,m.x);
            else rightThreat=Math.min(rightThreat,m.x);
          }
          const left=Math.max(edge,leftThreat),end=Math.min(right,rightThreat);
          const offset=Math.min(19,(end-left)*0.28);
          const near=left+(child.id===first?0:offset);
          const far=end-(child.id===first?offset:0);
          let refuge;
          if(battle.phase==='ruin') refuge=child.x<width/2?near:far;
          else if(leftThreat===-Infinity) refuge=Math.min(child.x,far-155);
          else if(rightThreat===Infinity) refuge=Math.max(child.x,near+155);
          else if(far-near<310) refuge=(near+far)/2;
          else refuge=clamp(child.x,near+155,far-155);
          // Even distant arrivals prompt a short dash away from the landing point.
          if(child.dash>0 && battle.phase!=='ruin' && leftThreat+155<=rightThreat-155){
            const away=child.x-leftThreat<rightThreat-child.x?1:-1;
            refuge=clamp(child.x+away*135*Math.min(dt,child.dash),leftThreat+155,rightThreat-155);
          }
          child.dash=Math.max(0,child.dash-dt);
          runTo(child,safety.steady(child,child.x,clamp(refuge,near,far),dt),135,dt);
        }
        return;
      }
      const center=(children[0].x+children[1].x)/2;
      const gap=Math.min(32,(right-edge)/3);
      if(children[0].fleeing){
        for(const child of children){
          child.fleeing=false;
          safety.reset(child);
          child.target=clamp(center,edge+gap/2,right-gap/2)+(child.id===first?-1:1)*gap/2;
        }
      }
      if(rest>0){
        rest=Math.max(0,rest-dt);
        for(const child of children){
          child.moving=false;
          child.direction=child.x<center?1:-1;
        }
        return;
      }
      if(children[0].target===null){
        const distance=115+playRoll()*210;
        const sign=center-edge<85?1:right-center<85?-1:playRoll()<0.5?-1:1;
        const goal=clamp(center+sign*distance,edge+gap,right-gap);
        children[leader].target=goal;
        children[1-leader].target=goal-sign*gap;
      }
      for(const child of children)runTo(child,child.target,child.id===leader?84:73,dt);
      if(children.every(child=>Math.abs(child.x-child.target)<0.05)){
        rest=0.4+playRoll()*1.4;leader=1-leader;
        for(const child of children)child.target=null;
      }
    }
    function advance(dt,battle,night=0) {
      if(!Number.isFinite(dt)||dt<=0) return;
      clock=(clock+dt)%(SEASON_SECONDS*4); motion=(motion+dt)%10000;
      play(dt,battle,night);
      const threats=battle.monsters.filter(m=>m.fall>=fallSeconds);
      for(const a of animals) {
        if(a.kind==='bird') {
          a.x+=a.direction*a.speed*dt;
          if(a.x>width+30) a.x=-30;
          if(a.x< -30) a.x=width+30;
          a.moving=true; a.phase+=dt*8; continue;
        }
        const edge=Math.min(16,width/2);
        const gap=safety.refuge(a.x,threats,width,edge,115);
        if(gap.distance<(a.fleeing?135:85) || battle.phase==='ruin') {
          a.fleeing=true; a.pause=0;
          const goal=battle.phase==='ruin'?(a.x<width/2?edge:width-edge):gap.target;
          a.target=safety.steady(a,a.x,goal,dt);
        } else {
          if(a.fleeing){a.target=null;a.pause=0.8;a.fleeing=false;safety.reset(a);}
          if(a.pause>0){a.pause-=dt;a.moving=false;continue;}
          if(a.target===null) a.target=clamp(a.x+(roll()<0.5?-1:1)*(45+roll()*125),edge,width-edge);
        }
        const dx=a.target-a.x;
        const move=Math.min(Math.abs(dx),a.speed*(a.fleeing?2.4:1)*dt);
        a.moving=move>0.001;
        if(a.moving){a.direction=Math.sign(dx);a.x+=a.direction*move;a.phase+=dt*(a.fleeing?16:9);}
        if(!a.fleeing&&Math.abs(a.target-a.x)<0.05){a.target=null;a.pause=1+roll()*3;}
      }
    }
    function setSeason(index,progress=0) {if(Number.isInteger(index)&&index>=0&&index<4) clock=(index+clamp(progress,0,0.999999))*SEASON_SECONDS;}
    function season() {return Math.floor(clock/SEASON_SECONDS);}
    function fixturePositions(battle) {
      if(fixtures) return fixtures;
      const spacing=battle.spacing();
      // Use the preplanned lots, not just erected houses, so the creek and
      // well never jump to a different place during ordinary construction.
      const occupied=Array.from({length:maxHouses+3},(_,id)=>{const x=battle.siteX(id),half=spacing*(id===0?0.96:0.48);return [x-half,x+half];}).sort((a,b)=>a[0]-b[0]);
      const gaps=[]; let end=0;
      for(const [left,right] of occupied){if(left>end) gaps.push([end,left]);end=Math.max(end,right);}
      if(end<width) gaps.push([end,width]);
      const anchor=clamp(battle.center()+((seed&1)?1:-1)*Math.min(145,width*0.16),0,width);
      const open=gaps.filter(([l,r])=>r-l>=8);
      const score=([l,r])=>Math.abs((l+r)/2-anchor)-Math.min(r-l,48)*2;
      open.sort((a,b)=>score(a)-score(b));
      const wellGap=open[0];
      const well=wellGap?{x:(wellGap[0]+wellGap[1])/2,size:clamp(wellGap[1]-wellGap[0]+12,30,48)}:{x:anchor,size:32};
      const creeks=gaps.filter(([l,r])=>r-l>=60 && (r<well.x-well.size/2 || l>well.x+well.size/2));
      creeks.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
      const region=creeks[0];
      const span=region?Math.min(160,region[1]-region[0]-8):Math.min(110,width*0.30);
      const creekX=region?(region[0]+region[1])/2:clamp(width*((seed&1)?0.15:0.85),span/2,width-span/2);
      // Reserve a field between planned doorways, even before the houses exist.
      let farm=width/2,clearance=-Infinity;
      for(let x=25;x<width-24;x+=3){
        let room=Math.min(x,width-x,Math.abs(x-well.x)-well.size/2,Math.abs(x-creekX)-span/2);
        for(const [l,r] of occupied)room=Math.min(room,Math.abs(x-(l+r)/2)-(r-l)*0.22);
        if(room>clearance){farm=x;clearance=room;}
      }
      return fixtures={farm,farmSize:clamp(clearance*1.85,24,82),well,creek:{x:creekX,span}};
    }
    function sprite(ctx,atlas,index,x,bottom,size,direction=1,bob=0,squash=1) {
      const aw=atlas?.naturalWidth||atlas?.width,ah=atlas?.naturalHeight||atlas?.height;
      if(!aw||!ah) return false;
      const [sx,sy,sw,sh]=clips[index];
      const scale=size/Math.max(sw,sh),w=sw*scale,h=sh*scale;
      ctx.save();ctx.translate(x,bottom-bob);ctx.scale(direction,squash);
      ctx.drawImage(atlas,sx*aw/1261,sy*ah/1247,sw*aw/1261,sh*ah/1247,-w/2,-h,w,h);
      ctx.restore();return true;
    }
    function line(ctx,color,w,x1,y1,x2,y2){ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
    function oval(ctx,color,x,y,rx,ry){ctx.beginPath();ctx.fillStyle=color;ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
    function treeFallback(ctx,t,y,seasonIndex){
      const x=t.x,h=t.size*0.83;
      const foliage=t.type===0?['#dbaaa5','#688462','#bd6740','#e7e5d8']:['#a8b873','#64804c','#d2a345','#e7e5d8'];
      line(ctx,'#775c41',5,x,y,x,y-h*0.72);
      for(const side of [-1,1]){
        line(ctx,'#775c41',3,x,y-h*0.35,x+side*h*0.24,y-h*0.69);
        line(ctx,'#775c41',2,x+side*h*0.16,y-h*0.56,x+side*h*0.28,y-h*0.83);
        if(seasonIndex!==3) oval(ctx,foliage[seasonIndex],x+side*h*0.15,y-h*0.7,h*0.23,h*0.22);
        else line(ctx,'#f3f0e5',2,x+side*h*0.16,y-h*0.57,x+side*h*0.28,y-h*0.84);
      }
      if(seasonIndex!==3) oval(ctx,foliage[seasonIndex],x,y-h*0.83,h*0.25,h*0.19);
      else oval(ctx,'#efeee4',x,y-2,h*0.32,3);
    }
    function creek(ctx,position,height,seasonIndex){
      const {x,span}=position;
      if(span<8) return;
      const l=x-span/2,r=x+span/2,y=height-5;
      ctx.beginPath();ctx.moveTo(l,y);ctx.quadraticCurveTo(l+span*0.2,y-21,x,y-17);ctx.quadraticCurveTo(r-span*0.18,y-30,r,y-8);ctx.quadraticCurveTo(r-span*0.2,y+3,l,y);ctx.closePath();
      ctx.fillStyle=seasonIndex===3?'#b1c8ca':'#698f8b';ctx.fill();
      ctx.beginPath();ctx.moveTo(l+span*0.1,y-4);ctx.quadraticCurveTo(x,y-24,r-span*0.08,y-8);ctx.quadraticCurveTo(x,y+2,l+span*0.1,y-4);ctx.closePath();ctx.fillStyle=seasonIndex===3?'#8facba':'#91b9b6';ctx.fill();
      for(let i=0;i<4;i++){
        const px=l+span*(0.18+i*0.21), wave=Math.sin(motion*1.7+i*2)*4;
        line(ctx,seasonIndex===3?'#e3edf0':'#c3d7cc',1,px+wave,y-6-i%2*4,px+wave+span*0.10,y-6-i%2*4);
      }
      for(let i=0;i<5;i++) oval(ctx,seasonIndex===3?'#e9e7dd':'#a59b87',l+span*(0.06+i*0.22),y-1-i%2*2,3+i%2,2);
    }
    function drawBackground(ctx,atlas,height,battle) {
      const current=season();
      const {creek:water}=fixturePositions(battle);
      creek(ctx,water,height,current);
      const fade=clamp((clock%SEASON_SECONDS-(SEASON_SECONDS-6))/6,0,1);
      const previousAlpha=Number.isFinite(ctx.globalAlpha)?ctx.globalAlpha:1;
      if(fade>0)ctx.globalAlpha=previousAlpha*(1-fade);
      vegetation(ctx,atlas,height,current);
      if(fade>0){ctx.globalAlpha=previousAlpha*fade;vegetation(ctx,atlas,height,(current+1)%4);}
      ctx.globalAlpha=previousAlpha;
    }
    function vegetation(ctx,atlas,height,current){
      for(const t of trees) {
        // Buildings are drawn later, so the trees remain in the background.
        if(!sprite(ctx,atlas,t.type*4+current,t.x,height-4,t.size,t.lean)) treeFallback(ctx,t,height-4,current);
      }
      for(const p of plants) {
        if(!sprite(ctx,atlas,8+current,p.x,height-3,p.size,p.direction)) {
          const color=['#88a16b','#6c9258','#b09a69','#e9ece7'][current];
          for(let i=-2;i<=2;i++) line(ctx,color,1.4,p.x+i*2,height-3,p.x+i*4,height-9-(2-Math.abs(i))*2);
          if(current===0||current===1) oval(ctx,current===0?'#dba8a1':'#dec279',p.x+2,height-13,2,2);
        }
      }
    }
    function drawWell(ctx,atlas,height,battle) {
      const {well,creek:water}=fixturePositions(battle);
      // In a densely built city the background water can disappear behind
      // the houses. Keep a slim foreground bank visible at the same location.
      if(battle.town.houses>=9){
        ctx.save();ctx.translate(0,height);ctx.scale(1,0.36);
        creek(ctx,water,0,season());ctx.restore();
      }
      if(!sprite(ctx,atlas,12,well.x,height-3,well.size)) {
        const x=well.x,y=height-3,s=well.size;
        oval(ctx,'#9a9380',x,y-s*0.15,s*0.39,s*0.15);
        oval(ctx,'#526764',x,y-s*0.29,s*0.3,s*0.12);
        for(const side of [-1,1]) line(ctx,'#826343',3,x+side*s*0.28,y-s*0.2,x+side*s*0.28,y-s*0.74);
        line(ctx,'#826343',3,x-s*0.33,y-s*0.74,x+s*0.33,y-s*0.74);
        line(ctx,'#968263',1,x,y-s*0.74,x,y-s*0.36);
      }
    }
    function drawAnimals(ctx,atlas,height) {
      for(const a of animals){
        const bird=a.kind==='bird';
        const bottom=bird?height-a.altitude+Math.sin(motion*1.5+a.phase*0.11)*9:height-1;
        const bob=a.moving&&!bird?Math.abs(Math.sin(a.phase))*1.5:0;
        const squash=bird?0.76+0.24*Math.sin(a.phase):1;
        const index=bird?15:a.kind==='cat'?13:14;
        if(sprite(ctx,atlas,index,a.x,bottom,a.size,bird?a.direction:-a.direction,bob,squash)) continue;
        const xx=a.x,yy=bottom-bob;
        oval(ctx,bird?'#927a61':a.kind==='cat'?'#bc9c79':'#ae8257',xx,yy-a.size*0.3,a.size*0.3,a.size*0.19);
        oval(ctx,'#bd9e78',xx+a.direction*a.size*0.24,yy-a.size*0.45,a.size*0.15,a.size*0.16);
        if(bird) line(ctx,'#776451',2,xx-6,yy-7,xx+4,yy-13-4*Math.sin(a.phase));
        else for(const side of [-1,1]) line(ctx,'#876a53',2,xx+side*5,yy-6,xx+side*5+Math.sin(a.phase)*side*2,yy-1);
      }
    }
    // Each frame uses its own body centre and sole baseline so the braid
    // and outstretched limbs don't shift the child when changing poses.
    const poses=[
      [[234,436],[664,399],[1108,434],[1550,428]],
      [[232,875],[665,834],[1105,876],[1555,865]]
    ];
    function drawChildren(ctx,height,atlas) {
      for(const child of children){
        const {id,x,direction,moving,fleeing,phase}=child;
        if(child.inside===1)continue;
        const stride=moving?Math.sin(phase):0;
        const lift=Math.abs(stride)*(fleeing?3:2);
        const crouch=fleeing&&!moving;
        const hair='#392d2b',skin='#f7c899',coat=id?'#efb954':'#609897';
        ctx.save();
        if(child.inside){
          const visible=1-child.inside;
          ctx.beginPath();ctx.rect(x-18*visible,height-36,36*visible,36);ctx.clip();
        }
        ctx.translate(x,height-1-id*2);
        ctx.scale(direction,1);
        oval(ctx,'rgba(50,33,21,0.25)',0,-0.5,7,1.3);
        if(atlas?.naturalWidth===1774 && atlas.naturalHeight===887){
          const frame=crouch?3:!moving?0:Math.abs(stride)>0.72?1:2;
          const [pivot,baseline]=poses[id][frame];
          const sx=frame*444,sy=id*445;
          const sw=Math.min(444,1774-sx),sh=id?442:445;
          const scale=30/420;
          ctx.translate(0,-lift*0.55);
          if(fleeing&&moving)ctx.rotate(0.08);
          ctx.drawImage(atlas,sx,sy,sw,sh,(sx-pivot)*scale,(sy-baseline)*scale,sw*scale,sh*scale);
          ctx.restore();
          continue;
        }
        ctx.translate(0,-lift);
        if(crouch)ctx.scale(1,0.79);
        for(const side of [-1,1]){
          const foot=side*(moving?5*stride:2),y=-1-Math.max(0,-side*stride)*2;
          line(ctx,side===1?'#e6d4b2':'#a79a84',3,side,-7,foot,y);
          oval(ctx,hair,foot+0.6,y,2.2,1);
        }
        // Flared hanbok hem, crossed collar and swinging sleeves.
        const hem=id?'#b54e44':'#394e62';
        ctx.beginPath();ctx.moveTo(-3,-12);ctx.lineTo(3,-12);
        ctx.lineTo(5,-5);ctx.quadraticCurveTo(0,-3,-6,-5);ctx.closePath();
        ctx.fillStyle=hem;ctx.fill();
        line(ctx,id?'#e67c61':'#647f8a',1,-2,-10,-3,-5.5);
        oval(ctx,coat,0,-12,4,4.8);
        line(ctx,'#fff0cf',1.4,-2,-15,2,-11);
        line(ctx,'#fff0cf',1.4,3,-15,0,-11);
        const hand=crouch?4:-1-5*stride;
        line(ctx,id?'#ae7137':'#395c60',4.6,-2,-13,hand,crouch?-16:-9);
        line(ctx,coat,3.4,-2,-13,hand,crouch?-16:-9);
        oval(ctx,skin,hand+0.5,crouch?-16:-8,1.5,1.5);
        ctx.translate(moving?(fleeing?2.4:1.2):0,0);
        oval(ctx,hair,0,-21,6.8,6.8);
        oval(ctx,skin,1.5,-19.6,5.45,5);
        oval(ctx,hair,-1,-24,5.5,3.4);
        oval(ctx,hair,-3.7,-22,2.5,4.2);
        oval(ctx,'#654c3c',-1,-25.5,3.4,0.7);
        if(id){
          for(let k=0;k<3;k++)oval(ctx,hair,-5-k*(moving?1.5:0.6),-20+k*2+stride,1.8,1.8);
          line(ctx,'#d85446',1.8,-7,-16+stride,moving?-12:-8,-13+stride);
        }else{
          oval(ctx,hair,-3,-28,2.9,2.3);
          line(ctx,'#c68245',1.3,-5,-26.7,-1,-26.7);
        }
        oval(ctx,skin,-2.7,-19,1.4,1.6);
        oval(ctx,'#ea987a',2.5,-18,1.65,0.9);
        oval(ctx,hair,4,-20,0.9,fleeing?1.55:1.15);
        if(fleeing)oval(ctx,'#884a39',5,-17.5,0.85,1);
        else line(ctx,'#9e5841',0.75,4,-16.9,5.3,-17.3);
        ctx.restore();
      }
    }
    function drawWeather(ctx,height) {
      const current=season();
      if(current===1) return;
      const span=Math.min(height-2,158);
      for(let i=0;i<particles.length;i++){
        const p=particles[i], y=height-span+((p.y+motion*p.rate)%1)*span;
        const x=((p.x+Math.sin(motion*0.9+p.phase)*p.drift+width)%width);
        const color=current===3?'rgba(247,247,238,0.85)':current===0?'rgba(234,171,173,0.70)':i%2?'rgba(199,120,57,0.78)':'rgba(213,171,61,0.78)';
        oval(ctx,color,x,y,current===3?1.7:2.4,current===3?1.7:1.4);
      }
    }
    return {sync,advance,setSeason,season,fixturePositions,drawBackground,drawWell,drawAnimals,drawChildren,drawWeather,get children(){return children;},get animals(){return animals;},get trees(){return trees;},get plants(){return plants;}};
  }
  const api={createScenery,cleanScenery,SEASONS,SEASON_SECONDS};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else globalThis.villageScenery=api;
})();
