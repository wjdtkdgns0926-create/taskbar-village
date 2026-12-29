(function () {
  'use strict';
  function freshTown(config, deaths = 0) {
    return { houses: 0, materials: 0, health: config.villageBaseHealth, deaths };
  }
  function maxHealth(config, houses) { return config.villageBaseHealth + config.villageHealthPerHouse * houses; }
  function normalizeTown(config, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { houses, materials, health, deaths } = value;
    if (!Number.isSafeInteger(houses) || houses < 0 || houses > config.maxHouses ||
        !Number.isSafeInteger(materials) || materials < 0 ||
        !Number.isSafeInteger(deaths) || deaths < 0 ||
        !Number.isFinite(health) || health < 0 || health > maxHealth(config, houses)) return null;
    if (health === 0) return { houses: 0, materials: 0, health: 0, deaths };
    return { houses, materials, health, deaths };
  }
  const api = { freshTown, maxHealth, normalizeTown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.villageTownState = api;
})();
