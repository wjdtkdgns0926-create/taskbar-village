'use strict';

const config = globalThis.villageConfig;
const i18n=globalThis.villageI18n;
let language=i18n.normalize(typeof location!=='undefined'?new URLSearchParams(location.search).get('lang'):'ko');
const t=(key,params)=>i18n.t(language,key,params);
const canvas = document.getElementById('village');
const ctx = canvas.getContext('2d');
let width = Math.max(1, window.innerWidth), height = window.innerHeight;
const battle = globalThis.createVillageBattle(config, width);
const scenery=globalThis.villageScenery.createScenery(config);
const life=globalThis.villageLife?.createLife();
const skyLayer=globalThis.villageLife?.createSky();
let soundEnabled=false,volumes={},bgmOptions={};
const bgmPlayer=globalThis.villageBgm?.createPlayer();
const lifeAtlas=typeof Image==='function'?new Image():null;
const workAtlas=typeof Image==='function'?new Image():null;
if(workAtlas){workAtlas.onload=draw;workAtlas.src='work-atlas.png';}
if(lifeAtlas){lifeAtlas.onload=draw;lifeAtlas.src='life-atlas.png';}
let frame = null, lastFrame = null;
let active = false;
const atlas = typeof Image === 'function' ? new Image() : null;
const natureAtlas = typeof Image === 'function' ? new Image() : null;
const childAtlas = typeof Image === 'function' ? new Image() : null;
let natureTexture=natureAtlas;
const clips = [
  [6,58,305,218],[316,60,310,218],[637,60,295,222],[941,62,308,216],
  [5,365,305,220],[314,365,312,218],[627,335,315,248],[943,366,310,212],
  [60,631,240,290],[374,640,182,281],[663,622,233,305],[1005,640,189,283],
  [46,953,204,292],[349,939,236,306],[688,936,190,310],[950,939,291,305]
];
function sprite(index, x, bottom, h, direction = 1, limit = Infinity, tilt = 0) {
  const [sx,sy,sw,sh] = clips[index];
  const scale = Math.min(h / sh, limit / sw);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(bottom));
  if(tilt) ctx.rotate(tilt);
  ctx.scale(direction, 1);
  ctx.drawImage(atlas, sx,sy,sw,sh, -sw*scale/2,-sh*scale,sw*scale,sh*scale);
  ctx.restore();
}
if (atlas) {
  atlas.onload = draw;
  atlas.src = 'atlas.png';
}
if(childAtlas){
  childAtlas.onload=draw;
  childAtlas.src='children-atlas.png';
}
if(natureAtlas){
  natureAtlas.onload=()=>{
    // Clean the low-opacity paper haze when compositing the watercolor
    // sprites onto a transparent desktop. Keep the original PNG unchanged.
    if(typeof document.createElement==='function'){
      try {
        const texture=document.createElement('canvas');
        texture.width=natureAtlas.naturalWidth;texture.height=natureAtlas.naturalHeight;
        const c=texture.getContext('2d');c.drawImage(natureAtlas,0,0);
        const pixels=c.getImageData(0,0,texture.width,texture.height);
        globalThis.villageScenery.cleanScenery(pixels.data,texture.width);
        c.putImageData(pixels,0,0);natureTexture=texture;
      } catch { natureTexture=natureAtlas; }
    }
    draw();
  };
  natureAtlas.src='scenery-atlas.png';
}
let published = battle.snapshot(), lastPublishedAt = 0;

function publishState(now = 0, force = false) {
  if (!force && now-lastPublishedAt<config.statePublishMs && published.materials===battle.town.materials &&
      published.phase===battle.phase) return;
  const state = battle.snapshot();
  if (JSON.stringify(state)===JSON.stringify(published)) return;
  window.village.save(state);
  published = state;
  if (now) lastPublishedAt = now;
}

function drawFloor() {
  // All entities terminate at this ground line.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillRect(0, height - 2, width, 2);
  ctx.fillStyle = 'rgba(45, 86, 67, 0.9)';
  ctx.fillRect(0, height - 1, width, 1);
}
function drawCorpse(corpse) {
  ctx.fillStyle = '#24222b';
  ctx.fillRect(corpse.x - 15, height - 5, 30, 5);
  ctx.fillStyle = corpse.color;
  ctx.fillRect(corpse.x - 9, height - 10, 18, 6);
  ctx.fillStyle = '#c5c2ba';
  ctx.fillRect(corpse.x - 4, height - 8, 8, 2);
  if (corpse.amount > 1) {
    ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#f5e9bd'; ctx.fillText(`×${corpse.amount}`, corpse.x, height - 11);
  }
}
function drawBuilding(x, w, h, center = false) {
  const y = height - h;
  // Geometry-only placeholder, aligned to the same ground as residents.
  ctx.fillStyle = center ? '#ad9272' : '#c9b184';
  ctx.fillRect(x - w / 2, y + 14, w, h - 14);
  ctx.strokeStyle = '#3b3831'; ctx.lineWidth = 2;
  ctx.strokeRect(x - w / 2 + 1, y + 15, w - 2, h - 16);
  const roof = center && battle.level() >= 2 ? '#4e555d' : '#8b623c';
  ctx.fillStyle = roof;
  ctx.fillRect(x - w / 2 - 5, y + 10, w + 10, 10);
  ctx.fillRect(x - w / 2 + 4, y + 5, w - 8, 6);
  ctx.fillRect(x - w / 4, y, w / 2, 6);
  ctx.fillStyle = '#514638';
  ctx.fillRect(x - 9, height - 26, 18, 26);
  ctx.fillStyle = '#727d69'; ctx.fillRect(x - w / 2 + 7, y + 24, 9, 10);
  if (center) ctx.fillRect(x + w / 2 - 16, y + 24, 9, 10);
}
const jobNames = { clear:true, build:true, upgrade:true };
function houseDetails(site,icon,x,top,now){
  const h=height-top,w=h*clips[icon][2]/clips[icon][3];
  const t=life.time+site.id*2.71;
  ctx.save();
  ctx.translate(x,top);
  if(life.snow>0){
    const straw=icon===0||icon===4;
    const palace=icon===6;
    const span=w*(straw?0.21:palace?0.16:0.28);
    const ridge=h*(palace?0.075:straw?0.09:0.08);
    ctx.globalAlpha=Math.min(0.86,life.snow*1.6);
    ctx.strokeStyle='#e3e8e4';ctx.lineCap='round';
    ctx.lineWidth=0.55+life.snow*Math.min(3.5,h*0.06);
    ctx.beginPath();ctx.moveTo(-span,ridge);
    ctx.quadraticCurveTo(0,ridge+h*(straw?-0.046:0.095),span,ridge);ctx.stroke();
    ctx.lineWidth*=0.66;
    for(let i=-4;i<=4;i++){
      const y=h*(palace?0.46:straw?0.49:icon===2?0.32:0.38)-i*i*h*0.004+Math.sin(i*17+site.id)*0.54;
      ctx.beginPath();ctx.moveTo(w*(i-0.42)*0.098,y);
      ctx.quadraticCurveTo(w*i*0.098,y+1,w*(i+0.43)*0.098,y);ctx.stroke();
    }
  }
  if((site.kind==='straw'||site.kind==='tile')&&now.hour>5&&now.hour<8){
    const dawn=Math.sin((now.hour-5)*Math.PI/3);
    const side=site.id%2?1:-1;
    ctx.fillStyle='#5e4437';
    ctx.fillRect(side*w*0.31-1.5,h*0.12,3,h*0.14);
    for(let i=0;i<6;i++){
      const p=(t*0.26+i/6)%1;
      ctx.globalAlpha=dawn*(1-p)*0.42;
      ctx.fillStyle='#e6dfd4';ctx.beginPath();
      ctx.ellipse(side*w*0.31+12*p+Math.sin(p*7-t)*p*4,h*0.12-p*37,1.5+5*p,2+4*p,0,0,Math.PI*2);ctx.fill();
    }
  }
  const damage=1-site.hp/config.buildingHP[site.kind];
  if(damage>0.22){
    ctx.globalAlpha=Math.min(0.95,(damage-0.22)*1.7);
    ctx.strokeStyle='#392822';ctx.lineWidth=1.35;
    for(const side of damage>0.62?[-1,1]:[site.id%2?1:-1]){
      const a=side*w*0.24;
      ctx.beginPath();ctx.moveTo(a,h*0.48);ctx.lineTo(a-3,h*0.61);
      ctx.lineTo(a+1,h*0.65);ctx.lineTo(a-3,h*0.84);ctx.stroke();
      for(let i=0;i<5;i++)ctx.fillRect(a+side*i*3,h-2-i%3,4,2+i%3);
    }
  }
  ctx.restore();
}
function constructionDebris(site,x,w){
  // Tie the debris to work progress, so it stops when the builder leaves.
  if(!site.progress||!battle.residents.some(r=>r.activity===site.work&&Math.abs(r.x-x)<11))return;
  ctx.save();
  for(let i=0;i<12;i++){
    const p=(site.progress*8+i*0.381)%1;
    const dx=(i%2?1:-1)*(w*(0.08+i%4*0.06)+p*12);
    ctx.globalAlpha=Math.sin(p*Math.PI)*(i<7?0.38:0.95);
    if(i<7){
      ctx.fillStyle='#d6b996';ctx.beginPath();
      ctx.ellipse(x+dx,height-3-p*10,3+5*p,2+4*p,0,0,Math.PI*2);ctx.fill();
    }else{
      ctx.fillStyle=i%2?'#b87c42':'#795035';
      ctx.fillRect(x+dx,height-3-4*p*(1-p)*(9+i),3,1.6);
    }
  }
  ctx.restore();
}
function drawVillage(now) {
  const s=battle.spacing();
  const besiegedSites=new Set(battle.monsters.filter(m=>m.attacking && m.rival===null).map(m=>m.target));
  for (const site of battle.sites) {
    const x=battle.siteX(site.id), hall=site.kind==='hall';
    const icon=hall ? (battle.level()===4?6:battle.level()>=2?5:4) : {straw:0,tile:1,market:2,school:3}[site.kind];
    const w=s*(hall?1.92:0.96), h=hall?78+battle.level()*11:72;
    const top=height-Math.min(h,w*clips[icon][3]/clips[icon][2]);
    const p=site.progress;
    const recovering=battle.phase==='rebuilding' && !site.hp;
    const ruinRatio=recovering?battle.ruinHealth(site)/(config.buildingHP[site.kind]*config.ruinHealthRatio):1;
    const besieged=besiegedSites.has(site.id);
    if (!site.hp && site.work!=='build') {
      const fraction=(site.work==='clear'?1-p:1)*(0.35+0.65*ruinRatio);
      if(atlas?.naturalWidth) sprite(7,x,height,h*0.78*fraction,site.id%2?-1:1,w*fraction);
      ctx.fillStyle='#544136';
      for(let j=0;j<Math.ceil(6*fraction);j++) ctx.fillRect(x+(j-3)*w/7,height-4-(j%3)*2,7,4+(j%3)*2);
      if(!site.work && !besieged) continue;
    } else if (site.work!=='build') {
      const hit=battle.impacts.find(i=>i.kind==='siege' && i.site===site.id);
      const shake=hit ? hit.dir*2*Math.cos(hit.age*48)*(1-hit.age/0.24) : 0;
      if(atlas?.naturalWidth) sprite(icon,x+shake,height,h,1,w);
      else drawBuilding(x,Math.min(60,w),h,hall);
      if(now)houseDetails(site,icon,x+shake,top,now);
    }
    if(site.work && site.work!=='clear') {
      const frameHeight=(height-top)*(0.2+p*0.8);
      ctx.fillStyle='#754b2c';
      for(const side of [-1,1]) ctx.fillRect(x+side*w*0.38,height-frameHeight,4,frameHeight);
      ctx.fillStyle='#c79552';
      for(let j=0;j<1+Math.floor(p*4);j++) ctx.fillRect(x-w*0.43,height-5-j*frameHeight/5,w*0.86,4);
      if(p>0.65) {
        ctx.strokeStyle='#654832';ctx.lineWidth=4;ctx.beginPath();
        ctx.moveTo(x-w*0.45,height-frameHeight+10);ctx.lineTo(x,height-frameHeight-4);
        ctx.lineTo(x+w*0.45,height-frameHeight+10);ctx.stroke();
      }
    }
    const bar=Math.min(65,w*0.84);
    const ratio=recovering?ruinRatio:site.hp/config.buildingHP[site.kind];
    const y=Math.min(top-8,height-54);
    if (besieged) {
      ctx.fillStyle='#292824';ctx.fillRect(x-bar/2-1,y-1,bar+2,6);
      ctx.fillStyle='#e06951';ctx.fillRect(x-bar/2,y,bar*ratio,4);
    }
    if(site.work) {
      constructionDebris(site,x,w);
      ctx.fillStyle='#ffcd71';ctx.fillRect(x-bar/2,y+(besieged?6:0),bar*p,3);
      ctx.font='11px "Malgun Gothic",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const label=t(site.work)+' '+Math.floor(p*100)+'%';
      const labelWidth=Math.max(80,ctx.measureText(label).width+8);
      ctx.fillStyle='#312a20';ctx.fillRect(x-labelWidth/2,y-20,labelWidth,17);
      ctx.fillStyle='#ffdd91';ctx.fillText(label,x,y-11);
    }
  }
}
// Pull back, spring forward at contact, then settle onto the ground.
function strike(t) {
  if(t < -0.32 || t >= 0.26) return 0;
  if(t < -0.12) return -0.55*(t+0.32)/0.2;
  if(t < 0) return -0.55+1.55*((t+0.12)/0.12)**2;
  return (1-t/0.26)**2;
}
function recoil(t) {
  return t<0 || t>=0.24 ? 0 : Math.sin(Math.PI*Math.sqrt(t/0.24));
}
function drawMonster(monster) {
  const size = config.monsterSize;
  const progress = Math.min(1, monster.fall / config.fallSeconds);
  const d=monster.direction;
  const thrust=monster.attacking ? strike(monster.swing-config.monsterHitAt) : 0;
  const flinch=monster.rival!==null ? recoil(monster.swing-config.counterHitAt) : 0;
  const cx=monster.x+d*(thrust*8-flinch*6);
  const tilt=d*(thrust*0.19-flinch*0.16);
  const x = Math.round(cx - size / 2);
  const y = Math.round(-size + height * progress-Math.max(0,thrust)*5-flinch*2);
  // Only a monster engaged in a duel is receiving a resident's counterattacks.
  const underAttack=monster.attacking && monster.rival!==null;
  if (atlas?.naturalWidth) {
    sprite(15,cx,y+size,size,d,Infinity,tilt);
    ctx.font = 'bold 13px "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#312421';
    ctx.fillText(monster.glyph,cx+d+tilt*11,y+size*0.69);
    if(underAttack) {
      ctx.fillStyle = '#482e2e'; ctx.fillRect(x,y-4,size,3);
      ctx.fillStyle = '#ed8b67'; ctx.fillRect(x,y-4,size*monster.hp/monster.maxHp,3);
    }
    return;
  }
  ctx.fillStyle = monster.color;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = '#eee9dd';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3d8';
  ctx.fillText(monster.glyph, cx, y + size / 2);
  if(underAttack) {
    ctx.fillStyle = 'rgba(24, 23, 26, 0.9)';
    ctx.fillRect(x, y - 7, size, 4);
    ctx.fillStyle = '#e88c77';
    ctx.fillRect(x, y - 7, size * Math.max(0, monster.hp / monster.maxHp), 4);
  }
}
function drawPalanquin(king) {
  const p=king.ride.progress;
  if(p===1) return;
  const depth=p*p;
  const scale=1-0.65*depth;
  const step=Math.sin(p*32);
  const d=king.direction;
  ctx.save();
  ctx.translate(king.x,height-depth*Math.min(19,battle.spacing()*0.2));
  ctx.scale(scale,scale);
  ctx.globalAlpha=Math.min(1,(1-p)*6);
  // Two bearers walking out of phase, with the poles at shoulder height.
  for(const side of [-1,1]) {
    const lift=side*step;
    if(atlas?.naturalWidth) sprite(8,side*33,-1-lift,34,d,Infinity,0.055*lift);
    else {
      ctx.fillStyle='#dab986';
      ctx.fillRect(side*33-6,-32-lift,12,31);
    }
  }
  ctx.translate(0,-Math.abs(step)*1.5);
  const rect=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const gold='#edbf65', red='#9d342b', dark='#44242a';
  rect(dark,-44,-19,88,4);
  rect('#cd8646',-43,-19,86,1);
  rect(dark,-20,-48,40,32);
  rect('#74242a',-17,-46,34,27);
  if(atlas?.naturalWidth) sprite(14,0,-10,38,d);
  else rect(gold,-7,-42,14,19);
  for(const side of [-1,1]) {
    rect(red,side*16-3,-48,6,30);
    rect(gold,side*16-1,-45,2,26);
    rect(gold,side*22-1,-46,2,9);
    rect('#d35036',side*22-2,-38+side*step,4,6);
  }
  rect(dark,-21,-26,42,16);
  rect(red,-19,-24,38,12);
  rect(gold,-19,-24,38,2);
  rect(gold,-19,-14,38,1);
  for(const x of [-12,0,12]) rect(gold,x-2,-20,4,4);
  // Curved blue-green eaves and a gilded roof finial.
  ctx.beginPath();
  ctx.moveTo(-26,-51);
  ctx.quadraticCurveTo(-14,-47,0,-60);
  ctx.quadraticCurveTo(14,-47,26,-51);
  ctx.lineTo(20,-46);ctx.lineTo(-20,-46);ctx.closePath();
  ctx.fillStyle='#244c4b';ctx.fill();
  ctx.strokeStyle=dark;ctx.lineWidth=1.3;ctx.stroke();
  rect(gold,-21,-47,42,1.5);
  rect(gold,-2,-63,4,5);
  rect(gold,-4,-60,8,2);
  ctx.restore();
}
function drawFan(r,x,bottom,thrust) {
  const warning=r.activity==='warn';
  const wave=warning?Math.sin(r.signal*10):0;
  const silk=r.id===0 || r.id===7 ? '#a5dbcc' : '#ffc690';
  ctx.save();
  ctx.translate(x,bottom);
  ctx.scale(r.direction,1);
  ctx.translate(6,-16);
  ctx.rotate(warning ? 0.6+wave*0.55 : r.attacking ? 0.45+thrust*1.15 : 0.96);
  ctx.fillStyle='#684431';
  ctx.fillRect(-1,-8,2,10);
  ctx.translate(0,-5);
  const size=warning || r.attacking ? 14 : 10;
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.lineTo(-size*0.8,-size*0.65);
  ctx.quadraticCurveTo(0,-size*1.5,size*0.8,-size*0.65);
  ctx.closePath();
  ctx.fillStyle=warning?'#ffdb79':silk;
  ctx.fill();
  ctx.strokeStyle='#643b2b';ctx.lineWidth=1.2;ctx.stroke();
  ctx.beginPath();
  for(const i of [-1,0,1]) {
    ctx.moveTo(0,0);
    ctx.lineTo(i*size*0.42,-size*(1-0.12*Math.abs(i)));
  }
  ctx.lineWidth=0.7;ctx.strokeStyle='#ac5c37';ctx.stroke();
  ctx.restore();
  if(warning && wave>0) {
    ctx.beginPath();
    for(const i of [-1,0,1]){
      ctx.moveTo(x+i*4,bottom-44);
      ctx.lineTo(x+i*8,bottom-48-wave*4);
    }
    ctx.lineWidth=3;ctx.strokeStyle='#913d29';ctx.stroke();
    ctx.lineWidth=1.5;ctx.strokeStyle='#ffe899';ctx.stroke();
  }
}
function drawResident(resident) {
  if(resident.ride) return;
  const d=resident.direction;
  const flinch=resident.attacking ? recoil(resident.swing-config.monsterHitAt) : 0;
  const thrust=resident.attacking ? strike(resident.swing-config.counterHitAt) : 0;
  const x = Math.round(resident.x+d*(thrust*5-flinch*(resident.role==='guard'?3:7)));
  if (atlas?.naturalWidth) {
    const female = resident.id % 2;
    const scholar=resident.role==='teacher'||resident.role==='noble';
    const icon = scholar ? (female?11:10) : ({king:14,guard:13,merchant:female?12:8})[resident.role] ?? (female?9:8);
    const running=resident.activity==='flee' && resident.moving;
    const bob = resident.moving ? Math.abs(Math.sin(resident.walkPhase*10))*(running?4:2) : 0;
    const cornered=resident.activity==='flee' && !running;
    const lean=resident.activity==='warn'?0.025*Math.sin(resident.signal*4):
      cornered?-0.09:0;
    const bottom=height-bob-flinch*2;
    sprite(icon,x,bottom,icon===14?49:icon===13?45:40,d,Infinity,d*(running?0.17:thrust*0.13-flinch*0.16+lean));
    if(resident.role==='noble' || resident.activity==='warn') drawFan(resident,x,bottom,thrust);
    if (resident.carrying) {
      ctx.fillStyle='#322745'; ctx.fillRect(x+resident.direction*10-5,height-23,10,9);
    } else if (resident.activity === 'trade') {
      ctx.fillStyle='#bc7938'; ctx.fillRect(x-8,height-17,16,8);
      ctx.fillStyle='#f5c052'; ctx.fillRect(x-6,height-20,6,4);
      ctx.fillStyle='#b64730'; ctx.fillRect(x+1,height-21,5,5);
    } else if (resident.activity === 'study' && !resident.moving) {
      ctx.fillStyle='#ffedc4'; ctx.fillRect(x-6,height-22,13,7);
      ctx.fillStyle='#765535'; ctx.fillRect(x,height-22,1,7);
    }
    if (jobNames[resident.activity] && !resident.moving) {
      ctx.fillStyle='#ffe9b4';
      ctx.fillRect(x+resident.direction*12,height-30+Math.sin(resident.walkPhase*13)*8,8,5);
    }
    return;
  }
  const y = height - config.residentSize;
  const stride = resident.moving ? Math.round(Math.sin(resident.walkPhase * 19) * 3) : 0;
  // Placeholders for future hand-drawn sprites.
  ctx.fillStyle = '#283e50';
  ctx.fillRect(x - 8 + stride, y + 27, 7, 13);
  ctx.fillRect(x + 1 - stride, y + 27, 7, 13);
  ctx.fillStyle = '#d7e4d8';
  ctx.fillRect(x - 10, y + 13, 20, 16);
  ctx.strokeStyle = '#324e4e';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 9, y + 14, 18, 14);
  ctx.fillStyle = '#e7c6a1';
  ctx.fillRect(x - 7, y + 2, 14, 12);
  ctx.fillStyle = '#273739';
  ctx.fillRect(x - 8, y, 16, 4);
  ctx.fillRect(x + resident.direction * 3 - 1, y + 7, 2, 2);
  const toolX = x + resident.direction * (resident.attacking ? 19 : 11);
  ctx.strokeStyle = resident.attacking ? '#ffeac0' : '#907c58';
  ctx.lineWidth = resident.attacking ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(x + resident.direction * 8, y + 22);
  ctx.lineTo(toolX, y + (resident.attacking ? 14 + thrust*8 : 8));
  ctx.stroke();
  if (resident.carrying > 0) {
    ctx.fillStyle = '#4b3847'; ctx.fillRect(x + resident.direction * 11 - 6, y + 18, 12, 12);
    ctx.strokeStyle = '#dfcbb0'; ctx.strokeRect(x + resident.direction * 11 - 5, y + 19, 10, 10);
  }
}
function drawImpact({x,dir,age,kind}) {
  const p=age/0.24, y=height-19;
  const counter=kind==='counter';
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(dir,1);
  ctx.globalAlpha=1-p*p;
  ctx.lineCap='round';
  // Three ember-edged claw tracks or a single rising blade of light.
  for(let i=counter?0:-1;i<=(counter?0:1);i++) {
    const offset=i*5, sign=counter?-1:1;
    ctx.beginPath();
    ctx.moveTo(offset-9+p*7,sign*(-14+p*9));
    ctx.quadraticCurveTo(offset+7,sign*(-6+p*7),offset+4,sign*(7+p*9));
    ctx.strokeStyle=counter?'#92522b':'#612d32';
    ctx.lineWidth=(counter?5:3.5)*(1-p);
    ctx.stroke();
    ctx.strokeStyle=counter?'#fff5bc':'#ff9259';
    ctx.lineWidth=(counter?3:1.8)*(1-p);
    ctx.stroke();
  }
  for(let i=0;i<7;i++) {
    const a=i*2.4, r=(i%2?19:13)*p;
    ctx.fillStyle=i%2?'#ffba54':'#fff5cd';
    ctx.fillRect(Math.cos(a)*r,Math.sin(a)*r-3,3-p,3-p);
  }
  ctx.restore();
}
let infoEnabled=false, lastInfo=null;
function updateInfo() {
  if(!infoEnabled) return;
  const town = battle.town;
  const text = battle.phase==='ruin' ? t('ruinCountdown',{n:Math.ceil(battle.phaseRemaining)}) :
    battle.phase==='rebuilding' ? t('rebuilding') :
    t('era'+battle.level())+' · '+t('houses')+' '+town.houses+'/'+config.maxHouses+' · '+t('residents')+' '+battle.residents.length+' · '+t('monsters')+' '+battle.monsters.length;
  const cost = battle.nextCost();
  const ruins = battle.sites.filter(s=>!s.hp && s.work!=='build').length;
  const resources = t('materials')+' '+town.materials+(cost===null?'':'/'+cost)+' · '+t('ruins')+' '+ruins+' · '+t('deaths')+' '+town.deaths+(active?'':' · '+t('paused'));
  if(lastInfo?.text===text && lastInfo.resources===resources) return;
  const level=battle.level(), clip=clips[level===4?6:level>=2?5:4];
  const roof=Math.min(78+level*11,battle.spacing()*1.92*clip[3]/clip[2]);
  lastInfo={text,resources,x:battle.center(),y:height-Math.max(roof+8,54)-28};
  window.village.showInfo(lastInfo);
}
function draw() {
  ctx.clearRect(0, 0, width, height);
  scenery.sync(battle.town.layoutSeed,width);
  const now=life?.state();
  if(now)scenery.setSeason(now.season,now.progress);
  drawFloor();
  scenery.drawBackground(ctx,natureTexture,height,battle);
  function drawBuildings(){
    if(now)skyLayer.draw(ctx,now.weather,width,height,life.time,true);
    drawVillage(now);
    scenery.drawWell(ctx,natureTexture,height,battle);
    if(now?.night>0){
      ctx.save();ctx.globalCompositeOperation='source-atop';
      ctx.fillStyle='rgba(19,34,74,'+(0.45*now.night)+')';
      ctx.fillRect(0,0,width,height);ctx.restore();
    }
  }
  if(!now)drawBuildings();
  else{
    villageLife.paint(ctx,lifeAtlas,life,now,width,height,battle,scenery.fixturePositions(battle),workAtlas,drawBuildings);
    globalThis.villageAmbient?.update(active&&soundEnabled&&!document.hidden,now,battle,width,life.herd,scenery.animals,volumes);
  }
  for (const corpse of battle.corpses) drawCorpse(corpse);
  // Keep both combatants visible in front of bystanders and passing raiders.
  for (const monster of battle.monsters) if(monster.rival===null) drawMonster(monster);
  scenery.drawAnimals(ctx,natureTexture,height);
  scenery.drawChildren(ctx,height,childAtlas);
  for (const resident of battle.residents) if(!resident.attacking) drawResident(resident);
  for (const monster of battle.monsters) if(monster.rival!==null) drawMonster(monster);
  for (const resident of battle.residents) if(resident.attacking) drawResident(resident);
  for (const resident of battle.residents) if(resident.ride) drawPalanquin(resident);
  for (const impact of battle.impacts) drawImpact(impact);
  if(!now||(now.season!==3&&now.weather==='clear'))scenery.drawWeather(ctx,height);
  if(now)skyLayer.draw(ctx,now.weather,width,height,life.time,false);
  bgmPlayer?.update(active&&!document.hidden,bgmOptions);
  updateInfo();
}
function setScenerySeason(index){life?.preview(index);scenery.setSeason(index);draw();}
function resize() {
  width = Math.max(1, window.innerWidth);
  height = Math.min(config.overlayHeight,window.innerHeight);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  battle.resize(width);
  draw();
  schedule();
}
function schedule() {
  if (frame === null && active && !document.hidden) frame = requestAnimationFrame(animate);
}
function animate(now) {
  frame = null;
  if (!active || document.hidden) { lastFrame = null; return; }
  if (lastFrame === null) lastFrame = now;
  const elapsed = now - lastFrame;
  const fps = battle.isBusy() || skyLayer?.raining ? config.framesPerSecond : config.strollFPS;
  if (elapsed >= 1000 / fps - 1) {
    lastFrame = now;
    const dt=Math.min(0.25,elapsed/1000);
    battle.step(dt);
    scenery.sync(battle.town.layoutSeed,width);
    life?.advance(dt,width,battle);
    scenery.advance(dt,battle,life?.state().night);
    publishState(now);
    draw();
  }
  schedule();
}
function haltAnimation() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  lastFrame = null;
}
function pause() { active = false; haltAnimation(); publishState(0, true); draw(); }
function resume() { active = true; draw(); schedule(); }
function spawn(letter) { if (active && !document.hidden) { battle.spawn(letter); schedule(); } }
function clear() { haltAnimation(); battle.reset(); publishState(0, true); draw(); schedule(); }
window.addEventListener('resize', resize);
window.addEventListener('pagehide',()=>bgmPlayer?.dispose());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {haltAnimation();globalThis.villageAmbient?.stop();bgmPlayer?.stop();}
  else resize();
});
function setLanguage(code){
  language=i18n.normalize(code);
  i18n.apply(document,language);
  document.title=t('title');
  lastInfo=null;
  draw();
}
window.village.onLanguage(setLanguage);
window.village.onWorld?.(options=>{
  life?.configure(options.realtime!==false,options.sky);
  volumes=options.volumes||{};
  soundEnabled=options.sound===true;
  bgmOptions=options;
  draw();
});
window.village.onOpacity?.(value=>{
  if (Number.isFinite(value) && value>=0.28 && value<=1) canvas.style.opacity=String(value);
});
window.village.onInfoToggle(enabled=>{
  infoEnabled=enabled;
  lastInfo=null;
  updateInfo();
});
window.village.onSpawn(spawn);
window.village.onClear(clear);
window.village.onPause(pause);
window.village.onResume(resume);
window.village.onRestore((state) => { haltAnimation(); battle.restore(state); published = battle.snapshot(); draw(); schedule(); });
window.village.onSaveRequest(() => window.village.saveFinal(battle.snapshot()));
resize();
setLanguage(language);
