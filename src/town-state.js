(function () {
  'use strict';
  function freshTown(config, deaths = 0) {
    return { houses: 0, materials: 0, health: config.villageBaseHealth, deaths };
  }
  function maxHealth(config, houses) { return config.villageBaseHealth + config.villageHealthPerHouse * houses; }
  function normalizeTown(config, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (value.version === 2) return validateBuildings(config, value);
    const { houses, materials, health, deaths } = value;
    if (!Number.isSafeInteger(houses) || houses < 0 || houses > config.maxHouses ||
        !Number.isSafeInteger(materials) || materials < 0 ||
        !Number.isSafeInteger(deaths) || deaths < 0 ||
        !Number.isFinite(health) || health < 0 || health > maxHealth(config, houses)) return null;
    const layout = Number.isInteger(value.layoutSeed) && value.layoutSeed >= 0 && value.layoutSeed <= 0xffffffff
      ? { layoutSeed: value.layoutSeed } : {};
    if (health === 0) return { houses: 0, materials: 0, health: 0, deaths, ...layout };
    return { houses, materials, health, deaths, ...layout };
  }
  function validateBuildings(config, data) {
    const { layoutSeed, materials, deaths, phase, remaining, sites } = data;
    const validCount = n => Number.isSafeInteger(n) && n >= 0;
    if (!validCount(layoutSeed) || layoutSeed > 0xffffffff || !validCount(materials) ||
        !validCount(deaths) || !['alive','ruin','rebuilding'].includes(phase) ||
        !Number.isFinite(remaining) || remaining < 0 || remaining > config.ruinSeconds ||
        !Array.isArray(sites) || sites.length > config.maxHouses + 3) return null;
    const ids = new Set(), clean = [];
    for (const site of sites) {
      if (!site || !validCount(site.id) || site.id > config.maxHouses+2 || ids.has(site.id)) return null;
      const { id, kind, hp, work, progress, ruinHp } = site;
      const validKinds = id === 0 ? ['hall'] : id <= config.maxHouses ? ['straw','tile'] :
        id === config.maxHouses+1 ? ['market'] : ['school'];
      if (!validKinds.includes(kind) || !Number.isFinite(hp) || hp < 0 || hp > config.buildingHP[kind] ||
          !['','clear','build','upgrade'].includes(work) || !Number.isFinite(progress) || progress < 0 ||
          progress > 1 || (work === 'upgrade' && (kind !== 'straw' || !hp)) ||
          (hp && (work === 'clear' || work === 'build')) ||
          (ruinHp!==undefined && (hp || !Number.isFinite(ruinHp) || ruinHp<=0 || ruinHp>config.buildingHP[kind]*config.ruinHealthRatio))) return null;
      ids.add(id);
      clean.push({id, kind, hp, work, progress,...(ruinHp===undefined?{}:{ruinHp})});
    }
    if ((phase === 'alive' && (!ids.has(0) || !clean.some(s=>s.hp))) ||
        (phase === 'ruin' && clean.some(s=>s.hp))) return null;
    return { version:2,...(data.palace===true&&clean.some(s=>s.id===0&&s.hp)?{palace:true}:{}), layoutSeed, materials, deaths, phase, remaining, sites:clean };
  }
  const api = { freshTown, maxHealth, normalizeTown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.villageTownState = api;
})();
