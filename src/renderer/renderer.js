'use strict';

const config = globalThis.villageConfig;
const canvas = document.getElementById('village');
const ctx = canvas.getContext('2d');
let width = Math.max(1, window.innerWidth), height = window.innerHeight;
const battle = globalThis.createVillageBattle(config, width);
let frame = null, lastFrame = null;
let active = false;
const atlas = typeof Image === 'function' ? new Image() : null;
const clips = [
  [6,58,305,218],[316,60,310,218],[637,60,295,222],[941,62,308,216],
  [5,365,305,220],[314,365,312,218],[627,335,315,248],[943,366,310,212],
  [60,631,240,290],[374,640,182,281],[663,622,233,305],[1005,640,189,283],
  [46,953,204,292],[349,939,236,306],[688,936,190,310],[950,939,291,305]
];
function sprite(index, x, bottom, h, direction = 1, limit = Infinity) {
  const [sx,sy,sw,sh] = clips[index];
  const scale = Math.min(h / sh, limit / sw);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(bottom));
  ctx.scale(direction, 1);
  ctx.drawImage(atlas, sx,sy,sw,sh, -sw*scale/2,-sh*scale,sw*scale,sh*scale);
  ctx.restore();
}
if (atlas) {
  atlas.onload = draw;
  atlas.src = 'atlas.png';
}
let published = battle.snapshot(), lastPublishedAt = 0;

function publishState(now = 0, force = false) {
  const state = battle.snapshot();
  if (JSON.stringify(state) === JSON.stringify(published)) return;
  const critical = state.houses !== published.houses || state.materials !== published.materials || state.deaths !== published.deaths || (state.health === 0) !== (published.health === 0);
  if (!force && !critical && now - lastPublishedAt < config.statePublishMs) return;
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
function drawVillage() {
  const center = width / 2;
  if (atlas?.naturalWidth) {
    const s = battle.spacing();
    if (battle.phase !== 'alive') return sprite(7,center,height,78);
    const level = battle.level();
    for (let i=0; i<battle.town.houses; i++) {
      const slot = Math.floor(i/2) + (level ? 2.55 : 1.35);
      sprite(battle.tiled(i) ? 1 : 0, center + (i%2 ? 1 : -1)*slot*s,height,72,1,s*0.99);
    }
    if (level) sprite(2,center-1.55*s,height,69,1,s);
    if (level >= 2) sprite(3,center+1.55*s,height,73,1,s);
    sprite(level === 4 ? 6 : level >= 2 ? 5 : 4,center,height,78+level*11,1,s*2);
    return;
  }
  if (battle.phase !== 'alive') {
    ctx.fillStyle = '#52453e'; ctx.fillRect(center - 34, height - 9, 68, 9);
    ctx.fillStyle = '#827467'; ctx.fillRect(center - 20, height - 23, 13, 16);
    ctx.fillRect(center + 12, height - 17, 18, 10);
    return;
  }
  const spacing = Math.min(75, Math.max(12, (width - 80) / 13));
  const houseWidth = Math.min(56, Math.max(10, spacing - 6));
  for (let i = 0; i < battle.town.houses; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const slot = Math.floor(i / 2) + 1;
    drawBuilding(center + side * slot * spacing, houseWidth, 54 + (i % 3) * 4);
  }
  drawBuilding(center, Math.min(72, Math.max(26, spacing)), 66 + battle.level() * 12, true);
}
function drawMonster(monster) {
  const size = config.monsterSize;
  const progress = Math.min(1, monster.fall / config.fallSeconds);
  const x = Math.round(monster.x - size / 2);
  const y = Math.round(-size + height * progress);
  if (atlas?.naturalWidth) {
    sprite(15,monster.x,y+size,size);
    ctx.font = 'bold 13px "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#312421';
    ctx.fillText(monster.glyph,monster.x+1,y+size*0.69);
    ctx.fillStyle = '#482e2e'; ctx.fillRect(x,y-4,size,3);
    ctx.fillStyle = '#ed8b67'; ctx.fillRect(x,y-4,size*monster.hp/monster.maxHp,3);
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
  ctx.fillText(monster.glyph, monster.x, y + size / 2);
  ctx.fillStyle = 'rgba(24, 23, 26, 0.9)';
  ctx.fillRect(x, y - 7, size, 4);
  ctx.fillStyle = '#e88c77';
  ctx.fillRect(x, y - 7, size * Math.max(0, monster.hp / monster.maxHp), 4);
}
function drawResident(resident) {
  const x = Math.round(resident.x);
  if (atlas?.naturalWidth) {
    const female = resident.id % 2;
    const icon = ({king:14,guard:13,teacher:female?11:10,merchant:female?12:8})[resident.role] ?? (female?9:8);
    const bob = resident.moving ? Math.abs(Math.sin(resident.walkPhase*10))*2 : 0;
    const reach = resident.attacking ? Math.sin(resident.walkPhase*23)*4*resident.direction : 0;
    sprite(icon,x+reach,height-bob,icon===14?49:icon===13?45:40,resident.direction);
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
    if (resident.attacking) {
      ctx.strokeStyle='#ffcc68'; ctx.lineWidth=2; ctx.beginPath();
      ctx.moveTo(x+resident.direction*12,height-9);
      ctx.lineTo(x+resident.direction*25,height-27+reach); ctx.stroke();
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
  ctx.lineTo(toolX, y + (resident.attacking ? 14 + Math.sin(resident.walkPhase * 25) * 7 : 8));
  ctx.stroke();
  if (resident.carrying > 0) {
    ctx.fillStyle = '#4b3847'; ctx.fillRect(x + resident.direction * 11 - 6, y + 18, 12, 12);
    ctx.strokeStyle = '#dfcbb0'; ctx.strokeRect(x + resident.direction * 11 - 5, y + 19, 10, 10);
  }
}
function drawStatus() {
  const town = battle.town;
  const text = battle.phase === 'ruin' ? `마을 멸망 · 재건까지 ${Math.ceil(battle.phaseRemaining)}초` : battle.phase === 'rebuilding' ? `생존자가 돌아왔습니다 · 재건 ${Math.ceil(battle.phaseRemaining)}초` :
    `${battle.era()} · 집 ${town.houses}/${config.maxHouses} · 주민 ${battle.residents.length} · 괴물 ${battle.monsters.length}`;
  const cost = battle.nextCost();
  const resources = `재료 ${town.materials}${cost === null ? ' (건설 완료)' : `/${cost}`} · 체력 ${Math.ceil(town.health)}/${battle.maxHealth()} · 멸망 ${town.deaths}${active ? '' : ' · 정지'}`;
  ctx.font = '12px "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const panelWidth = Math.min(width, Math.ceil(Math.max(ctx.measureText(text).width, ctx.measureText(resources).width)) + 24);
  const panelX = (width - panelWidth) / 2, panelY = Math.max(0, height - 170);
  ctx.fillStyle = 'rgba(29, 36, 34, 0.80)';
  ctx.fillRect(panelX, panelY, panelWidth, 43);
  ctx.fillStyle = '#f5f2e6';
  ctx.fillText(text, width / 2, panelY + 11, Math.max(1, panelWidth - 8));
  ctx.fillText(resources, width / 2, panelY + 26, Math.max(1, panelWidth - 8));
  const barWidth = Math.max(1, panelWidth - 16);
  ctx.fillStyle = '#493b39'; ctx.fillRect(panelX + 8, panelY + 36, barWidth, 4);
  ctx.fillStyle = '#8cc7a3'; ctx.fillRect(panelX + 8, panelY + 36, barWidth * town.health / battle.maxHealth(), 4);
}
function draw() {
  ctx.clearRect(0, 0, width, height);
  drawFloor();
  drawVillage();
  for (const corpse of battle.corpses) drawCorpse(corpse);
  for (const monster of battle.monsters) drawMonster(monster);
  for (const resident of battle.residents) drawResident(resident);
  drawStatus();
}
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
  if (frame === null && active && !document.hidden && battle.isBusy()) frame = requestAnimationFrame(animate);
}
function animate(now) {
  frame = null;
  if (!active || document.hidden) { lastFrame = null; return; }
  if (lastFrame === null) lastFrame = now;
  const elapsed = now - lastFrame;
  if (elapsed >= 1000 / config.framesPerSecond - 1) {
    lastFrame = now;
    battle.step(Math.min(0.25, elapsed / 1000));
    publishState(now);
    draw();
  }
  if (battle.isBusy()) schedule();
  else lastFrame = null;
}
function haltAnimation() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  lastFrame = null;
}
function pause() { active = false; haltAnimation(); publishState(0, true); draw(); }
function resume() { active = true; draw(); schedule(); }
function spawn() { if (active && !document.hidden) { battle.spawn(); schedule(); } }
function clear() { haltAnimation(); battle.reset(); publishState(0, true); draw(); }
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) haltAnimation();
  else resize();
});
window.village.onSpawn(spawn);
window.village.onClear(clear);
window.village.onPause(pause);
window.village.onResume(resume);
window.village.onRestore((state) => { haltAnimation(); battle.restore(state); published = battle.snapshot(); draw(); schedule(); });
window.village.onSaveRequest(() => window.village.saveFinal(battle.snapshot()));
resize();
