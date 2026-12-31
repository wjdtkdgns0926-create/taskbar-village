'use strict';

const fs = require('node:fs');
const path = require('node:path');
const modes = Object.freeze(['auto', 'translucent', 'solid']);

function pointInBounds(point, bounds) {
  return point.x >= bounds.x && point.x < bounds.x + bounds.width &&
    point.y >= bounds.y && point.y < bounds.y + bounds.height;
}

function createOverlayOpacity(publish, {setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
  let mode = 'auto', inside = false, typing = false, timer = null, last = 1;
  function update() {
    const value = mode === 'solid' ? 1 : mode === 'translucent' ? 0.42 : inside ? 0.28 : typing ? 0.48 : 1;
    if (value !== last) { last = value; publish(value); }
  }
  function clearInput() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    typing = false;
    update();
  }
  return {
    get mode() { return mode; },
    setMode(next) {
      if (!modes.includes(next) || mode === next) return;
      mode = next;
      inside = false;
      clearInput();
    },
    setPointerInside(value) { inside = !!value; update(); },
    noteInput() {
      if (mode !== 'auto') return;
      if (timer !== null) clearTimer(timer);
      typing = true;
      // Only an idle countdown, never an input timestamp or history.
      timer = setTimer(() => { timer = null; typing = false; update(); }, 2500);
      update();
    },
    clearInput,
    reset() { inside = false; clearInput(); }
  };
}

function createOpacitySettings(directory) {
  const file = path.join(directory, 'opacity.json');
  return {
    load() {
      try { const mode = JSON.parse(fs.readFileSync(file, 'utf8')); return modes.includes(mode) ? mode : 'auto'; }
      catch { return 'auto'; }
    },
    save(mode) {
      if (!modes.includes(mode)) return false;
      try {
        fs.mkdirSync(directory, {recursive:true});
        fs.writeFileSync(file+'.tmp', JSON.stringify(mode), 'utf8');
        fs.renameSync(file+'.tmp', file);
        return true;
      } catch { return false; }
    }
  };
}

module.exports = { modes, pointInBounds, createOverlayOpacity, createOpacitySettings };
