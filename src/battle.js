(function () {
  'use strict';
  const safety=typeof module!=='undefined'?require('./refuge'):globalThis.villageRefuge;
  const state = typeof module !== 'undefined' && module.exports ? require('./town-state') : globalThis.villageTownState;

  function createBattle(config, initialWidth, random = Math.random) {
    let width = Math.max(1, initialWidth), nextId = 1, idleSeconds = 0;
    let phase = 'alive', phaseRemaining = 0, unlimitedRaid = false;
    const residents = [], monsters = [], corpses = [], sites = [], impacts = [];
    const town = {};
    const market = config.maxHouses+1, school = market+1;
    const siteAt = id => sites.find(s => s.id === id);
    const homes = () => sites.filter(s => s.id > 0 && s.id <= config.maxHouses);
    const standing = () => sites.filter(s => s.hp > 0);
    const ruinHealth = s => s.ruinHp ?? config.buildingHP[s.kind]*config.ruinHealthRatio;
    const siegeable = s => !!s && (s.hp>0 || (phase==='rebuilding' && ruinHealth(s)>0));
    let palace=false;
    const level = () => palace&&siteAt(0)?.hp?4:Math.min(3,Math.floor(town.houses/config.housesPerLevel));
    const era = () => ['시골 마을','장터 마을','기와 마을','도시','왕도'][level()];
    const nextCost = () => homes().length >= config.maxHouses ? null : config.houseBaseCost + config.houseCostStep * homes().length;
    const clamp = (x,min,max) => Math.min(max,Math.max(min,x));
    function onGround(x,size) {
      const edge = Math.min(size/2,width/2);
      return clamp(x,edge,width-edge);
    }
    const choose = items => items[Math.floor(random()*items.length)];
    const snapshot = () => ({
      version:2,...(palace?{palace:true}:{}), layoutSeed:town.layoutSeed, materials:town.materials, deaths:town.deaths,
      phase, remaining:phaseRemaining, sites:sites.map(({id,kind,hp,work,progress,ruinHp})=>({id,kind,hp,work,progress,...(ruinHp===undefined?{}:{ruinHp})}))
    });

    // Signed distances from the hall. Plan all lots before construction so
    // adding a house or rebuilding a ruin never shifts its neighbours.
    let origin, pitch, buildOrder;
    const lots = [];
    const residences=new Map();
    const center = () => width * origin;
    const spacing = () => Math.min(124, width * pitch);
    const siteX = id => center() + lots[id] * spacing();
    const houseX = i => siteX(homes()[i]?.id ?? buildOrder[i]);
    // Keep physical lot IDs stable for saves. Only the order of new starts
    // depends on the growth pattern, independently of monster spawn timing.
    function planGrowth(roll) {
      const ids=Array.from({length:config.maxHouses},(_,i)=>i+1);
      const pattern=town.layoutSeed%4;
      const order=[];
      const take=(pool,n)=>order.push(pool.splice(Math.floor(roll()*Math.min(n,pool.length)),1)[0]);
      if(pattern===0) {
        // A small core with occasional gaps.
        while(ids.length) take(ids,order.length<3?2:4);
      } else if(pattern===1) {
        // Start near the end of a street, then build either side of that house.
        const streets=[-1,1].map(side=>ids.filter(id=>lots[id]*side>0)).filter(s=>s.length>=4);
        const street=streets[Math.floor(roll()*streets.length)];
        const start=street.length-2-Math.floor(roll()*Math.floor(street.length/4));
        const anchor=street[start];
        const neighbors=[street[start-1],street[start+1]];
        order.push(anchor);
        take(neighbors,2);
        take(neighbors,1);
        const rest=ids.filter(id=>!order.includes(id));
        rest.sort((a,b)=>Math.abs(lots[a]-lots[anchor])-Math.abs(lots[b]-lots[anchor]));
        while(rest.length) take(rest,3);
      } else if(pattern===2) {
        // Two outlying settlements fill the road between them.
        const left=ids.filter(id=>lots[id]<0).reverse();
        const right=ids.filter(id=>lots[id]>0).reverse();
        const ends=roll()<0.5?[left,right]:[right,left];
        for(const end of ends) if(end.length) take(end,2);
        while(left.length || right.length) {
          take(roll()*(left.length+right.length)<left.length?left:right,2);
        }
      } else {
        // Scattered farmsteads, later joined by infill.
        while(ids.length) take(ids,ids.length);
      }
      return order;
    }
    function planLots() {
      let seed = town.layoutSeed;
      function roll() {
        seed = (seed + 0x6D2B79F5) >>> 0;
        let z = Math.imul(seed ^ seed >>> 15, seed | 1);
        z ^= z + Math.imul(z ^ z >>> 7, z | 61);
        return ((z ^ z >>> 14) >>> 0) / 4294967296;
      }
      // The hall can start anywhere along almost the entire taskbar.
      origin = 0.07 + roll()*0.86;
      lots[0] = 0;
      const count = config.maxHouses+2;
      const nearSide = roll()<0.5 ? -1 : 1;
      const offsets = [];
      const streets = [-1,1].map(side=>{
        const distances=[];
        // Different yards and irregular gaps give each street its own shape.
        let distance = (side===nearSide ? 1.56 : 1.98) + roll()*0.22;
        for(let i=0;i<count;i++) {
          if(i) distance += 1.04 + roll()**2*0.85;
          distances.push(distance);
        }
        return distances;
      });
      // Choose the split that fits the largest building scale on both sides.
      // An edge hall may have no available lots on its short side.
      // The empty side still reserves room for the eventual palace roof.
      const span=(street,n)=>n?street[n-1]+0.72:1.08;
      let left=0;
      pitch=0;
      for(let n=0;n<=count;n++){
        const fit=Math.min(origin/span(streets[0],n),(1-origin)/span(streets[1],count-n));
        if(fit>pitch){pitch=fit;left=n;}
      }
      offsets.push(...streets[0].slice(0,left).map(x=>-x),...streets[1].slice(0,count-left));
      offsets.sort((a,b)=>Math.abs(a)-Math.abs(b));
      // Reserve public buildings at varying distances within the settlement.
      const marketSlot = 3+Math.floor(roll()*3);
      const schoolSlot = 6+Math.floor(roll()*4);
      let id=1;
      offsets.forEach((distance,i)=>{
        lots[i===marketSlot ? market : i===schoolSlot ? school : id++]=distance;
      });
      buildOrder=planGrowth(roll);
      // Assign four distinct homes, even when all houses lie on one side.
      const houses=lots.slice(1,market);
      const available=[...houses];
      residences.clear();
      for(const [resident,side,fraction] of [[0,-1,0.28],[13,1,0.28],[7,-1,0.78],[12,1,0.78]]){
        const preferred=available.filter(x=>x*side>0);
        const pool=preferred.length?preferred:available;
        const target=pool[Math.round((pool.length-1)*fraction)];
        residences.set(resident,target);
        available.splice(available.indexOf(target),1);
      }
    }
    function homeX(i) {
      const safe = standing();
      const anchor = safe.length ? siteX(safe[i % safe.length].id) : center();
      return onGround(anchor + ((i % 3)-1)*Math.min(spacing()*0.32,config.residentSpacing),24);
    }
    const tiled = i => homes()[i]?.kind === 'tile';
    function addSite(id,kind,work='') {
      const site = {id,kind,hp:work ? 0 : config.buildingHP[kind],work,progress:0};
      sites.push(site);
      return site;
    }
    function role(id) {
      if (level() === 4 && id === 14 && siteAt(0)?.hp) return 'king';
      if (level() === 4 && residences.has(id)) return 'noble';
      if (level() >= 3 && [6,8,10].includes(id)) return 'guard';
      if (siteAt(school)?.hp && [4,5].includes(id)) return 'teacher';
      if (siteAt(market)?.hp && [2,3].includes(id)) return 'merchant';
      return 'farmer';
    }
    // Each resident has a separate random stream. Walking never changes the
    // sequence of monster spawns or the choice of the next building plot.
    function rollWalk(r) {
      r.walkSeed = (Math.imul(r.walkSeed,1664525)+1013904223) >>> 0;
      return r.walkSeed / 4294967296;
    }
    function post(r) {
      if (r.role==='king') return center();
      if (r.role==='noble') return center()+residences.get(r.id)*spacing();
      if (r.role==='merchant' || r.role==='teacher') {
        return siteX(r.role==='merchant'?market:school) + (r.id%2?1:-1)*spacing()*0.26;
      }
      return null;
    }
    function strollRadius(r) {
      return r.role==='king' ? Math.min(54,spacing()*0.6) : spacing()*(r.role==='noble'?0.5:0.17);
    }
    function returnToPost(r,dt,anchor) {
      if(anchor===null) return false;
      const radius=strollRadius(r);
      const left=onGround(anchor-radius,30),right=onGround(anchor+radius,30);
      const target=onGround(anchor,30);
      // A return is a single trip, not a per-frame correction at the edge of
      // the stroll area. Finish it before choosing another walking destination.
      if(r.trip&&(r.trip.x<left || r.trip.x>right)) r.trip=null;
      if(r.x>=left-0.01 && r.x<=right+0.01 &&
         !(r.activity==='return'&&Math.abs(r.x-target)>0.01)) return false;
      r.trip=null;
      r.activity='return';
      move(r,target,config.residentSpeed*0.5,dt);
      if(r.moving) r.walkPhase+=dt;
      return true;
    }
    function stroll(r, dt) {
      const anchor = post(r);
      const side = r.id%2 ? 1 : -1;
      if (!r.trip) {
        const roll = () => rollWalk(r);
        let activity = 'stroll', x;
        if (anchor !== null) {
          activity = r.role==='merchant' ? 'trade' : r.role==='teacher' ? 'teach' : 'stroll';
          // Keep the two vendors on opposite sides of the same counter.
          const radius = strollRadius(r);
          const sign = r.x>anchor ? -1 : 1;
          x = anchor + sign*radius*(0.4+0.6*roll());
          // At a screen edge the chosen side can be clamped to our feet.
          if(Math.abs(onGround(x,30)-r.x)<Math.min(2,radius*0.2))
            x=anchor-sign*radius*(0.4+0.6*roll());
        } else {
          const guard = r.role==='guard';
          const safe = standing();
          // A remote market or school may be the only nearby destination.
          // Leave its frontage before considering another visit.
          const other = safe.filter(s=>Math.abs(siteX(s.id)-r.x)>spacing()*0.72);
          const nearby = other.filter(s=>Math.abs(siteX(s.id)-r.x)<spacing()*3);
          const choices = !other.length ? safe : guard || !nearby.length ? other : nearby;
          const site = choices[Math.floor(roll()*choices.length)];
          const base = site ? siteX(site.id) : center();
          const radius = spacing()*(safe.length<=1 ? 1.2 : 0.65);
          x = base + (base<r.x ? -1 : 1)*radius*(0.35+0.65*roll());
          if (guard) activity='patrol';
          else if (site?.id===market || site?.id===school) {
            activity=site.id===market?'shop':'study';
            x=base+side*spacing()*0.53;
          }
          // Clamping an edge lot or revisiting a stall can yield the same pixel.
          const stride=Math.min(18,spacing()*0.5);
          if(Math.abs(onGround(x,30)-r.x)<stride) {
            x=r.x+(r.x<width/2?1:-1)*stride*2;
            activity=guard?'patrol':'stroll';
          }
        }
        if(anchor===null){
          const crowd=y=>residents.reduce((n,other)=>n+(other!==r&&Math.abs((other.trip?.x??other.x)-y)<26?1:0),0);
          const options=[x,x-30,x+30,x-55,x+55].map(y=>onGround(y,30));
          x=options.reduce((best,y)=>Math.abs(y-r.x)>16&&crowd(y)<crowd(best)?y:best);
        }
        r.trip={ x:onGround(x,30), activity, speed:config.strollSpeed[r.role]*(0.8+0.4*roll()),
          rest:config.strollPauseMin+roll()*(config.strollPauseMax-config.strollPauseMin) };
      }
      const trip=r.trip;
      r.activity=trip.activity;
      move(r,trip.x,trip.speed,dt);
      if(r.moving) r.walkPhase+=dt*trip.speed/35;
      else {
        if (r.role==='merchant' || r.role==='teacher') r.direction=-side;
        trip.rest-=dt;
        if(trip.rest<=0) r.trip=null;
      }
    }
    function royalRide(r,dt,alarm) {
      r.trip=null;
      const radius=Math.min(54,spacing()*0.6);
      if(!r.ride) {
        const offset=clamp((r.x-center())/radius,-1,1);
        r.ride={progress:0,offset,side:Math.sign(offset)||r.direction,entering:true};
      }
      const ride=r.ride;
      // Finish entering even during a short raid. Reverse an exit on a new alarm.
      if(alarm) ride.entering=true;
      else if(ride.progress===1) {
        ride.entering=false;
        ride.side=-ride.side;
        ride.offset=ride.side*0.9;
      }
      ride.progress=clamp(ride.progress+(ride.entering?1:-1)*dt/1.65,0,1);
      const p=ride.progress;
      const arc=ride.side*(1-Math.abs(ride.offset))*0.7*Math.sin(Math.PI*p);
      const x=center()+radius*(ride.offset*(1-p)+arc);
      r.direction=Math.sign(x-r.x) || r.direction;
      r.x=x;
      r.moving=p>0 && p<1;
      r.activity=p===1?'shelter':ride.entering?'enterPalace':'leavePalace';
      if(!p) { r.ride=null; r.activity='stroll'; }
    }
    function flee(r,dt) {
      // Choose a clear stretch of street, never running through a raider
      // just because a distant building is safe.
      let left=18,right=width-18;
      const nearest=nearestTo(monsters,r.x);
      for(const m of monsters) {
        if(m.x<r.x) left=Math.max(left,m.x+36);
        else right=Math.min(right,m.x-36);
      }
      const buffer=Math.max(72,spacing()*1.4);
      const gap=safety.refuge(r.x,monsters,width,18,buffer);
      if(gap.distance<buffer*1.3){
        r.escape=null;
        r.activity='flee';
        move(r,safety.steady(r,r.x,gap.target,dt),config.residentSpeed*0.86,dt);
        if(r.moving)r.walkPhase+=dt*1.65;
        return;
      }
      const lo=Math.max(left,r.x-buffer), hi=Math.min(right,r.x+buffer);
      if(!r.escape || r.escape.time<=0 || r.escape.x<left || r.escape.x>right) {
        const away=nearest.x<=r.x ? 1 : -1;
        let preferred=away>0 ? hi : lo;
        // Once clear, move between nearby safe doorways instead of continuing
        // all the way to the edge of the monitor.
        if(Math.abs(nearest.x-r.x)>buffer) {
          const cover=standing().map(s=>siteX(s.id))
            .filter(x=>x>=lo && x<=hi && Math.abs(x-r.x)>24 &&
              monsters.every(m=>Math.abs(m.x-x)>buffer*0.8));
          if(cover.length) preferred=cover[Math.floor(rollWalk(r)*cover.length)];
          else if(Math.abs(preferred-r.x)<12) {
            // A clear road back from the screen edge is safer than a dead end.
            const clearance=Math.abs(nearest.x-r.x)-buffer*0.8;
            preferred=r.x-away*Math.min(clearance,buffer*0.6);
          }
        }
        const fallback=(left+right)/2;
        const x=left>right ? fallback : clamp(preferred,left,right);
        r.escape={x:onGround(x,36),time:0.85+rollWalk(r)*0.6};
      }
      r.escape.time-=dt;
      r.activity='flee';
      move(r,safety.steady(r,r.x,r.escape.x,dt),config.residentSpeed*0.86,dt);
      if(r.moving) r.walkPhase+=dt*1.65;
    }
    function standWatch(r,dt,anchor) {
      // Walk a short beat around the assigned post while awaiting a target.
      const radius=Math.min(42,spacing()*0.55);
      const left=onGround(anchor-radius,30), right=onGround(anchor+radius,30);
      if(r.x<=left+0.01) r.direction=1;
      else if(r.x>=right-0.01) r.direction=-1;
      move(r,r.direction>0?right:left,config.strollSpeed[r.role],dt);
      if(r.moving) r.walkPhase+=dt;
    }
    const threatensMarket=m=>m.target===market || Math.abs(m.x-siteX(market))<spacing()*0.65;
    function warnOrEvade(r,dt) {
      const threat=nearestTo(monsters,r.x);
      r.signal=(r.signal??r.id*0.7)+dt;
      const danger=Math.max(90,spacing()*1.45);
      if(Math.abs(threat.x-r.x)<danger*(r.activity==='flee'?1.35:1)) {
        flee(r,dt);
        if(r.moving) return;
      }
      // Even when cornered, turn toward the danger and wave for help.
      r.escape=null;
      r.activity='warn';
      // Keep watching the same side when two threats are equally close.
      const side=Math.sign(threat.x-r.x);
      if(side && side!==r.direction && !monsters.some(m=>
        Math.sign(m.x-r.x)===r.direction && Math.abs(m.x-r.x)<Math.abs(threat.x-r.x)+12)){
        r.lookTime=(r.lookTime||0)+dt;
        if(r.lookTime>=0.45){r.direction=side;r.lookTime=0;}
      }else r.lookTime=0;
    }
    function routine(r, dt, opponent) {
      const job = r.role, alarm = monsters.length > 0;
      if(!alarm||opponent){safety.reset(r);r.lookTime=0;}
      if(!alarm) {
        if(['warn','flee','defend'].includes(r.activity)) r.trip=null;
        r.caution=0;
        r.signal=null;
      }
      if(job==='king' && (alarm || r.ride)) {
        royalRide(r,dt,alarm);
        return true;
      }
      // Unassigned civilians keep their routines on the safe side of town.
      if(alarm&&!opponent&&!r.carrying&&
         (job==='merchant'||job==='teacher'||job==='noble'||(job==='farmer'&&r.id===1&&level()))){
        const radius=170+Math.min(220,monsters.length*12);
        const anchor=post(r);
        const near=monsters.some(m=>Math.abs(m.x-r.x)<radius||Math.abs(m.x-(anchor??r.x))<radius||
          (job==='noble'&&monsters.length>=5&&m.target===0));
        if(near)r.caution=1.2+(r.id%5)*0.37;
        else if(r.caution>0)r.caution-=dt;
        else{
          safety.reset(r);r.escape=null;
          if(!returnToPost(r,dt,anchor)) stroll(r,dt);
          return true;
        }
      }
      if(alarm && (job==='teacher' || job==='noble')) {
        r.trip=null;
        if(opponent) { r.escape=null; r.activity='defend'; return false; }
        warnOrEvade(r,dt);
        return true;
      }
      if(job==='merchant' && alarm) {
        r.trip=null;
        if(opponent) { r.escape=null; r.activity='defend'; return false; }
        if(r.id===2 && monsters.some(m=>m.fall<config.fallSeconds && threatensMarket(m))) {
          r.activity='defend';
          move(r,post(r),config.residentSpeed,dt);
          if(r.moving) r.walkPhase+=dt;
          return true;
        }
        flee(r,dt);
        return true;
      }
      if(alarm && job==='farmer' && r.id===1 && level() && !r.carrying) {
        r.trip=null;
        flee(r,dt);
        return true;
      }
      r.escape=null;
      const civilian = ['teacher','noble','merchant','king'].includes(job);
      if (!alarm && !r.carrying && (civilian || !corpses.length)) {
        if(returnToPost(r,dt,post(r))) return true;
        stroll(r,dt);
        return true;
      }
      if (alarm || r.carrying) r.trip=null;
      r.activity = alarm ? 'defend' : 'work';
      return false;
    }
    function addResident(x=homeX(residents.length)) {
      const id=residents.length;
      const r={id,x,direction:x<center()?1:-1,role:role(id),moving:false,attacking:false,carrying:0,walkPhase:0,
        walkSeed:(town.layoutSeed ^ Math.imul(id+1,0x9e3779b9))>>>0, trip:null};
      r.x=post(r) ?? x;
      residents.push(r);
    }
    function clearActors() {
      monsters.length=0; corpses.length=0; residents.length=0; impacts.length=0;
      nextId=1; idleSeconds=0; unlimitedRaid=false;
    }
    function restore(value) {
      const data = state.normalizeTown(config,value) || state.freshTown(config);
      Object.assign(town,{layoutSeed:data.layoutSeed ?? Math.floor(random()*2**32), materials:data.materials,deaths:data.deaths});
      clearActors();
      sites.length=0;
      planLots();
      if (data.version===2) {
        sites.push(...data.sites);
        phase=data.phase;
        phaseRemaining=data.remaining;
      } else {
        const ratio = data.health / state.maxHealth(config,data.houses);
        addSite(0,'hall');
        for(let i=0;i<data.houses;i++) {
          const tile = data.houses>config.tileThreshold && (i>=config.tileThreshold || i<data.houses-config.tileThreshold-1);
          addSite(buildOrder[i],tile?'tile':'straw');
        }
        if(data.houses>=3) addSite(market,'market');
        if(data.houses>=6) addSite(school,'school');
        for(const site of sites) site.hp *= ratio;
        phase = ratio ? 'alive':'ruin';
        phaseRemaining = ratio ? 0:config.ruinSeconds;
      }
      town.houses=homes().filter(s=>s.hp).length;
      palace=!!siteAt(0)?.hp&&(data.palace===true||town.houses===config.maxHouses);
      if(phase!=='ruin') {
        const target=config.residentCount+(palace?config.maxHouses:phase==='alive'?homes().filter(s=>s.hp || s.work!=='build').length:town.houses);
        while(residents.length<target) addResident();
      }
    }
    function reset() { restore(state.freshTown(config)); }
    function resize(newWidth) {
      newWidth = Math.max(1, newWidth);
      const ratio = newWidth / width; width = newWidth;
      impacts.length=0;
      for (const resident of residents) {
        resident.trip=null;
        resident.escape=null;
        if(resident.ride) royalRide(resident,0,monsters.length>0);
        else resident.x=onGround(post(resident) ?? resident.x*ratio,30);
      }
      for (const monster of monsters) monster.x = onGround(monster.x * ratio, config.monsterSize);
      for (const corpse of corpses) corpse.x = onGround(corpse.x * ratio, config.monsterSize);
    }
    function spawn(letter) {
      if (phase === 'ruin') return null;
      idleSeconds = 0;
      // Keep a capital siege unlimited even when its first houses fall.
      if (!monsters.length) unlimitedRaid = false;
      if (level()===4) unlimitedRaid = true;
      const health = config.monsterBaseHealth + config.monsterHealthPerLevel * level();
      const limit=config.maxMonsters+config.monsterLimitPerLevel*level();
      if (!unlimitedRaid && monsters.length >= limit) {
        const target = monsters.reduce((a, b) => a.hp <= b.hp ? a : b);
        target.hp += health; target.maxHp += health;
        return target;
      }
      const monster = {
        id: nextId++, x: onGround(random() * width, config.monsterSize),
        fall: 0, hp: health, maxHp: health,
        glyph: typeof letter==='string' && /^[^\s\p{C}]$/u.test(letter) ? letter : choose(config.glyphs), color: choose(config.monsterColors),
        attacking: false, moving: false, direction: 1, rival: null, swing: 0
      };
      monsters.push(monster);
      return monster;
    }
    function move(entity, target, speed, dt, stopDistance = 0) {
      const distance = target - entity.x;
      const amount = Math.min(speed * dt, Math.max(0, Math.abs(distance) - stopDistance));
      if (amount > 0) { entity.x += Math.sign(distance) * amount; entity.direction = Math.sign(distance); }
      entity.moving = amount > 0;
    }
    function nearestTo(items, x) {
      return items.reduce((nearest, current) => !nearest || Math.abs(current.x - x) < Math.abs(nearest.x - x) ? current : nearest, null);
    }
    function addCorpse(monster) {
      if (corpses.length >= config.maxCorpses) {
        nearestTo(corpses, monster.x).amount++;
      } else {
        corpses.push({ x: monster.x, color: monster.color, monsterId: monster.id, amount: 1, age: 0 });
      }
    }
    function pickUp(resident, corpse) {
      resident.carrying = corpse.amount;
      corpses.splice(corpses.indexOf(corpse), 1);
      resident.attacking = false;
    }
    function destroyTown() {
      town.deaths=Math.min(Number.MAX_SAFE_INTEGER,town.deaths+1);
      town.materials=0;
      town.houses=0;palace=false;
      clearActors();
      for(const s of sites) { s.work=''; s.progress=0; }
      phase='ruin'; phaseRemaining=config.ruinSeconds;
    }
    // A defender interrupts the siege. Both sprites and hits use one clock.
    function attack(m, defender, site, dt) {
      const rival=defender?.id ?? null;
      if (!m.attacking || m.rival!==rival) m.swing=0;
      m.rival=rival;
      m.attacking=true;
      const end=m.swing+dt;
      const crossed=t=>m.swing<t && end>=t;
      if(crossed(config.monsterHitAt)) {
        impacts.push({x:m.x+m.direction*16,dir:m.direction,age:0,kind:defender?'claw':'siege',site:site.id});
        if(!defender) {
          const damage=config.monsterDamagePerSecond*config.attackCycle;
          if(site.hp>0) {
            site.hp=Math.max(0,site.hp-damage);
            if(site.hp<1e-7) {
              if(site.id===0)palace=false;
              site.hp=0; site.work=''; site.progress=0;
              town.houses=homes().filter(s=>s.hp).length;
              m.attacking=false;
            }
          } else if(phase==='rebuilding') {
            site.ruinHp=Math.max(0,ruinHealth(site)-damage);
            if(site.ruinHp<1e-7) {
              site.ruinHp=0; site.work=''; site.progress=0;
              sites.splice(sites.indexOf(site),1);
              m.attacking=false;
            }
          }
        }
      }
      if(defender && crossed(config.counterHitAt)) {
        const power=defender.role==='guard'?3:1;
        m.hp=Math.max(0,m.hp-config.residentDamagePerSecond*power*config.attackCycle);
        impacts.push({x:m.x+m.direction*8,dir:-m.direction,age:0,kind:'counter'});
      }
      m.swing=end%config.attackCycle;
    }
    function raid(dt, opponents) {
      const targets=sites.filter(siegeable);
      const load=new Map();
      for(const m of monsters) {
        if(siegeable(siteAt(m.target))) load.set(m.target,(load.get(m.target)||0)+1);
      }
      for(const m of monsters) {
        m.moving=false;
        if(m.fall<config.fallSeconds) {
          m.fall=Math.min(config.fallSeconds,m.fall+dt);
          continue;
        }
        let target=siteAt(m.target);
        if(!siegeable(target)) {
          // Prefer nearby buildings, but divert attackers away from crowded ones.
          const score=s=>Math.abs(siteX(s.id)-m.x)+(load.get(s.id)||0)*spacing()*2.5;
          for(const s of targets) if(siegeable(s) && (!siegeable(target) || score(s)<score(target))) target=s;
          if(!siegeable(target)) continue;
          m.attacking=false; m.swing=0; m.rival=null;
          m.target=target.id;
          load.set(m.target,(load.get(m.target)||0)+1);
        }
        const opponent=opponents.get(m);
        const defender=opponent && Math.abs(opponent.x-m.x)<=config.attackRange+8 ? opponent : null;
        const x=defender ? defender.x : siteX(target.id);
        const reach=defender ? config.attackRange : config.siegeRange;
        m.direction=Math.sign(x-m.x) || m.direction;
        if(!defender && Math.abs(x-m.x)<reach) {
          // Make space to swing even when landing directly on the doorway.
          move(m,onGround(x-m.direction*reach,config.monsterSize),config.monsterSpeed,dt);
          m.direction=Math.sign(x-m.x) || m.direction;
        } else move(m,x,config.monsterSpeed,dt,reach);
        if(Math.abs(m.x-x)<=reach+0.01) {
          // Let a fighter step out from under a monster that landed on them.
          if(defender && (m.x<reach+12 || m.x>width-reach-12)) m.direction=m.x<width/2?1:-1;
          attack(m,defender,target,dt);
        } else {
          m.attacking=false; m.rival=null; m.swing=0;
        }
      }
      if(phase==='rebuilding' ? !sites.length : !standing().length) destroyTown();
    }
    function planWork() {
      if(sites.some(s=>s.work)) return;
      const ruined=sites.find(s=>!s.hp);
      if(ruined) {
        if(phase==='rebuilding' || idleSeconds>=config.recoveryDelay) ruined.work='clear';
        return;
      }
      if(phase==='rebuilding') {
        if(monsters.length) return;
        if(!siteAt(0)) return addSite(0,'hall','build');
        phase='alive'; idleSeconds=0; return;
      }
      if(monsters.length>=config.buildMonsterLimit) return;
      if(level()>=1 && !siteAt(market)) return addSite(market,'market','build');
      if(level()>=2 && !siteAt(school)) return addSite(school,'school','build');
      const cost=nextCost();
      if(cost!==null && town.materials>=cost) {
        const id=buildOrder.find(n=>!siteAt(n));
        town.materials-=cost;
        return addSite(id,town.houses>=config.tileThreshold?'tile':'straw','build');
      }
      if(town.houses>config.tileThreshold && idleSeconds>=config.recoveryDelay) {
        const candidates=homes().filter(s=>s.kind==='straw');
        if(candidates.length) choose(candidates).work='upgrade';
      }
    }
    function workAt(r,s,dt) {
      r.activity=s.work;
      r.attacking=false;
      const x=siteX(s.id);
      move(r,x,config.residentSpeed,dt,10);
      r.walkPhase+=dt;
      if(Math.abs(r.x-x)>10.01) return;
      s.progress=Math.min(1,s.progress+dt/config.workSeconds[s.work]);
      if(s.progress<1-1e-8) return;
      s.progress=0;
      if(s.work==='clear') { s.work='build'; return; }
      if(s.work==='upgrade') s.kind='tile';
      s.hp=config.buildingHP[s.kind];
      delete s.ruinHp;
      s.work='';
      town.houses=homes().filter(h=>h.hp).length;
      if(town.houses===config.maxHouses&&siteAt(0)?.hp)palace=true;
      if(residents.length<config.residentCount+town.houses) addResident(x);
    }
    function step(dt) {
      if(!Number.isFinite(dt)||dt<=0) return;
      for(let i=impacts.length-1;i>=0;i--) {
        impacts[i].age+=dt;
        if(impacts[i].age>=0.24) impacts.splice(i,1);
      }
      if(phase==='ruin') {
        phaseRemaining=Math.max(0,phaseRemaining-dt);
        if(phaseRemaining>1e-8) return;
        phaseRemaining=0; phase='rebuilding';
        while(residents.length<config.residentCount) addResident();
      }
      if(monsters.length) idleSeconds=0;
      else {
        const heal=Math.min(dt,Math.max(0,idleSeconds+dt-config.recoveryDelay));
        idleSeconds+=dt;
        for(const s of sites) if(s.hp) s.hp=Math.min(config.buildingHP[s.kind],s.hp+heal*config.recoveryPerSecond);
      }
      for(const c of corpses) c.age=Math.min(config.corpseSettleSeconds,c.age+dt);
      planWork();
      const site=sites.find(s=>s.work);
      const grounded=monsters.filter(m=>m.fall>=config.fallSeconds);
      const pending=new Set();
      for(const r of residents) {
        const next=role(r.id);
        if(next===r.role)r.changeIn=null;
        if(next!==r.role && !r.carrying) {
          if(next==='farmer'&&r.role!=='king'){
            r.changeIn=(r.changeIn??(5+r.id%5))-dt;
            if(r.changeIn>0)continue;
          }
          r.changeIn=null;
          r.role=next;
          r.trip=null;
          r.ride=null;
          r.escape=null;
          r.signal=null;
        }
      }
      const builder=site && monsters.length<config.buildMonsterLimit ?
        nearestTo(residents.filter(r=>!r.carrying && r.role==='farmer'),siteX(site.id)):null;
      const fighters=residents.filter(r=>r!==builder && !r.carrying &&
        (r.role==='guard'||(r.role==='merchant' && r.id===2)||
          (r.role==='noble' && (r.id===0 || r.id===13))||
          (r.role==='farmer' && (!level()||r.id!==1))));
      const defenders=new Map(), opponents=new Map();
      const available=grounded.slice();
      function pair(r,m) {
        defenders.set(r,m);
        opponents.set(m,r);
        available.splice(available.indexOf(m),1);
      }
      // Keep active duels paired when another fighter or monster moves closer.
      for(const r of fighters) {
        const m=available.find(m=>m.rival===r.id && Math.abs(m.x-r.x)<=config.attackRange+8);
        if(m) pair(r,m);
      }
      // A vendor intercepts threats at the stalls before distant guards mobilize.
      const vendor=fighters.find(r=>r.role==='merchant');
      if(vendor && !defenders.has(vendor)) {
        const threat=nearestTo(available.filter(threatensMarket),vendor.x);
        if(threat) pair(vendor,threat);
      }
      // Nearby threats first. A single raider never pulls the entire garrison.
      const priority={guard:0,noble:1,farmer:2,merchant:3};
      fighters.sort((a,b)=>priority[a.role]-priority[b.role]);
      for (const r of fighters) {
        if (!available.length) break;
        if(defenders.has(r) || r===vendor) continue;
        const candidates=r.role==='noble' ? available.filter(m=>m.target===0 ||
          Math.abs(m.x-center())<spacing() || Math.abs(m.x-r.x)<spacing()*1.5) : available;
        if(candidates.length) pair(r,nearestTo(candidates,r.x));
      }
      if(monsters.length) { raid(dt,opponents); if(phase==='ruin') return; }
      for(const resident of residents) {
        resident.attacking=false; resident.moving=false;
        if(resident===builder && site.work && siteAt(site.id)===site) { resident.trip=null; workAt(resident,site,dt); continue; }
        if(routine(resident,dt,defenders.get(resident))) continue;
        if(resident.carrying) {
          const depot=siteAt(0)?.hp?siteAt(0):standing()[0];
          const x=depot?siteX(depot.id):center();
          move(resident,x,config.residentSpeed,dt,config.collectRange);
          if(Math.abs(resident.x-x)<=config.collectRange+0.01) {
            town.materials=Math.min(Number.MAX_SAFE_INTEGER,town.materials+resident.carrying);
            resident.carrying=0;
          }
        } else {
          const target=defenders.get(resident);
          const nearbyCorpse=target ? null : nearestTo(corpses.filter(c=>c.age>=config.corpseSettleSeconds&&!pending.has(c)),resident.x);
          if(nearbyCorpse) pending.add(nearbyCorpse);
          if(target && target.rival===resident.id) {
            move(resident,onGround(target.x+target.direction*config.attackRange,24),config.residentSpeed,dt);
            resident.direction=-target.direction;
            resident.swing=target.swing;
            resident.attacking=true;
          } else if(target) {
            if(target.x!==resident.x) resident.direction=Math.sign(target.x-resident.x);
            const guard=resident.role==='guard';
            move(resident,target.x,config.residentSpeed*(guard?1.5:1),dt,config.attackRange);
          } else if(nearbyCorpse) {
            resident.trip=null;
            move(resident,nearbyCorpse.x,config.residentSpeed,dt,config.collectRange);
            if(Math.abs(nearbyCorpse.x-resident.x)<=config.collectRange+0.01) pickUp(resident,nearbyCorpse);
          } else if (!monsters.length) {
            stroll(resident,dt);
            continue;
          } else {
            standWatch(resident,dt,homeX(resident.id));
            continue;
          }
        }
        if(resident.moving||resident.attacking) resident.walkPhase+=dt;
      }
      for(let i=monsters.length-1;i>=0;i--) {
        const m=monsters[i];
        if(m.hp<=0.000001) { addCorpse(m); monsters.splice(i,1); }
      }
    }
    function isBusy() {
      const cost=nextCost();
      return phase!=='alive' || monsters.length>0 || corpses.length>0 ||
        sites.some(s=>s.work || s.hp<config.buildingHP[s.kind]) || (cost!==null && town.materials>=cost) ||
        residents.some(r=>r.carrying || r.attacking || r.ride);
    }
    reset();
    return {town,residents,monsters,corpses,sites,impacts,siteX,spawn,step,reset,restore,snapshot,resize,isBusy,
      level,era,center,houseX,spacing,tiled,nextCost,ruinHealth,get phase(){return phase;},get phaseRemaining(){return phaseRemaining;}};
  }
  if(typeof module!=='undefined' && module.exports) module.exports={createBattle};
  else globalThis.createVillageBattle=createBattle;
})();
