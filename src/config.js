(function () {
  'use strict';
  const config = Object.freeze({
    overlayHeight: 300, // device-independent pixels (DIP)
    autoHideMargin: 2,
    maxMonsters: 60,
    maxCorpses: 60,
    monsterSize: 36,
    monsterBaseHealth: 3,
    monsterHealthPerLevel: 2,
    monsterSpeed: 46,
    residentCount: 3,
    residentSize: 40,
    residentSpeed: 165,
    residentDamagePerSecond: 3,
    residentSpacing: 46,
    attackRange: 24,
    collectRange: 12,
    corpseSettleSeconds: 0.45,
    villageBaseHealth: 300,
    villageHealthPerHouse: 20,
    monsterDamagePerSecond: 0.05,
    houseBaseCost: 60,
    houseCostStep: 60,
    maxHouses: 12,
    housesPerLevel: 3,
    buildMonsterLimit: 10,
    recoveryDelay: 10,
    recoveryPerSecond: 2,
    ruinSeconds: 5,
    rebuildSeconds: 3,
    saveIntervalMs: 5000,
    statePublishMs: 1000,
    fallSeconds: 2,
    framesPerSecond: 30,
    glyphs: Object.freeze(Array.from('가나다라마바사아자차카타파하ABCDEFGHIJKLMNOPQRSTUVWXYZ')),
    monsterColors: Object.freeze(['#4e393f', '#51476b', '#354f4e', '#60463a'])
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = config;
  else globalThis.villageConfig = config;
})();
