'use strict';
// Synthetic rate patterns only. No real keyboard data is used or logged.
const config = require('../src/config');
const { createBattle } = require('../src/battle');
for (const [rate, on, off] of [[2, 30, 30], [4, 40, 20], [6, 40, 20], [8, 90, 30]]) {
  let seed = 12345;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const battle = createBattle(config, 1920, random);
  let credit = 0, firstDeath = null, maxHouses = 0;
  for (let i = 0; i < 3600 * 30; i++) {
    const time = i / 30;
    if (time % (on + off) < on) {
      credit += rate / 30;
      while (credit >= 1) { battle.spawn(); credit--; }
    } else credit = 0;
    battle.step(1 / 30);
    if (battle.town.deaths && firstDeath === null) firstDeath = Math.round(time);
    maxHouses = Math.max(maxHouses, battle.town.houses);
  }
  console.log(JSON.stringify({ rate, on, off, firstDeath, maxHouses, final: battle.snapshot() }));
}
