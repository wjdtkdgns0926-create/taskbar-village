'use strict';

const config = globalThis.villageConfig;
const canvas = document.getElementById('village');
const ctx = canvas.getContext('2d');
const blocks = [];
let width = 0, height = 0;
let frame = null, lastFrame = null;

function draw() {
  ctx.clearRect(0, 0, width, height);
  // The floor is exactly the bottom edge of the overlay. Nothing is drawn
  // below it; the houses and residents will stand on this line later.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillRect(0, height - 2, width, 2);
  ctx.fillStyle = 'rgba(45, 86, 67, 0.9)';
  ctx.fillRect(0, height - 1, width, 1);

  for (const block of blocks) {
    const size = config.blockSize;
    const landing = Math.max(0, height - size);
    const progress = Math.min(1, block.age / config.fallSeconds);
    const x = block.position * Math.max(0, width - size);
    const y = -size + (landing + size) * progress;
    ctx.globalAlpha = Math.min(1, Math.max(0, (config.fallSeconds + config.landSeconds - block.age) / config.landSeconds));
    ctx.fillStyle = block.color;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = '#f7f6ea';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  }
  ctx.globalAlpha = 1;
}

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

function animate(now) {
  frame = null;
  if (document.hidden) { lastFrame = null; return; }
  if (lastFrame === null) lastFrame = now;
  const elapsed = now - lastFrame;
  if (elapsed >= 1000 / config.framesPerSecond - 1) {
    lastFrame = now;
    const dt = Math.min(0.25, elapsed / 1000);
    for (const block of blocks) block.age += dt;
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (blocks[i].age >= config.fallSeconds + config.landSeconds) blocks.splice(i, 1);
    }
    draw();
  }
  if (blocks.length) frame = requestAnimationFrame(animate);
  else lastFrame = null;
}

function spawn() {
  if (document.hidden || blocks.length >= config.maxBlocks) return;
  // Random appearance is independent of which key produced the signal.
  blocks.push({ position: Math.random(), color: config.colors[Math.floor(Math.random() * config.colors.length)], age: 0 });
  if (frame === null) frame = requestAnimationFrame(animate);
}

function clear() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  lastFrame = null;
  blocks.length = 0;
  draw();
}

window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else resize(); });
window.village.onSpawn(spawn);
window.village.onClear(clear);
resize();
