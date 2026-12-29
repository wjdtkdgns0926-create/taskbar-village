(function () {
  'use strict';

  const townState = typeof module !== 'undefined' && module.exports
    ? require('./town-state') : globalThis.villageTownState;

  function createBattle(config, initialWidth, random = Math.random) {
    let width = Math.max(1, initialWidth), nextId = 1, idleSeconds = 0;
    let phase = 'alive', phaseRemaining = 0;
    const residents = [], monsters = [], corpses = [];
    const town = townState.freshTown(config);
    const maxHealth = () => townState.maxHealth(config, town.houses);
    const level = () => Math.floor(town.houses / config.housesPerLevel);
    const nextCost = () => town.houses >= config.maxHouses ? null : config.houseBaseCost + config.houseCostStep * town.houses;
    const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
    const range = (size) => Math.min(size / 2, width / 2);
    const onGround = (x, size) => clamp(x, range(size), width - range(size));
    const homeX = (index) => onGround(width / 2 + (index - (residents.length - 1) / 2) * config.residentSpacing, 20);
    const choose = (values) => values[Math.floor(random() * values.length)];
    const snapshot = () => ({ ...town });
    let clock = 0;
    const era = () => ['시골 마을','장터 마을','기와 마을','도시','왕도'][level()];
    const spacing = () => Math.min(112, width / 16);
    const tiled = (i) => town.houses >= 6 && (i >= 5 || i < town.houses - 6);
    function role(id) {
      if (level() === 4 && id === 14) return 'king';
      if (level() >= 3 && [6,8,10].includes(id)) return 'guard';
      if (level() >= 2 && [4,5].includes(id)) return 'teacher';
      if (level() >= 1 && [2,3].includes(id)) return 'merchant';
      return 'farmer';
    }
    function routine(r, dt) {
      const job = role(r.id);
      const alarm = monsters.length > 0;
      const civilian = ['teacher','merchant','king'].includes(job);
      r.role = job;
      r.activity = alarm ? 'defend' : 'work';
      if (r.carrying || (!alarm && corpses.length && !civilian)) return false;
      if (alarm && !civilian && (job === 'guard' || r.id !== 1 || !level())) return false;
      if (!level()) return false;
      const side = r.id % 2 ? 1 : -1;
      const wave = Math.sin(clock * 0.68 + r.id * 2);
      let offset = side * (1 + r.id % 6 + wave * 0.45);
      if (job === 'king') offset = wave * 0.48;
      if (job === 'merchant') { offset = -1.55 + side * 0.21 + wave * 0.09; r.activity = 'trade'; }
      if (job === 'teacher') { offset = 1.55 + side * 0.21 + wave * 0.09; r.activity = 'teach'; }
      if (r.id === 0 || r.id === 1) {
        const school = level() >= 2 && Math.floor(clock / 12 + r.id) % 2;
        offset = (school ? 1 : -1) * (1.04 + (level() < 2 ? r.id*1.03 : 0));
        r.activity = school ? 'study' : 'shop';
      }
      if (job === 'guard') offset = (r.id - 8) * 2 + wave;
      if (alarm) {
        r.activity = 'shelter';
        offset = job === 'king' ? 0 : side * (2.55 + Math.floor(r.id/2));
      }
      move(r, onGround(width / 2 + spacing() * offset, 30), alarm ? config.residentSpeed : job === 'king' ? 13 : 30, dt);
      if (!alarm && civilian && job !== 'king' && Math.abs(r.x-width/2-spacing()*offset)<2) r.direction = -side;
      if (r.moving) r.walkPhase += dt;
      return true;
    }

    function addResident() {
      const resident = { id: residents.length, x: width / 2, direction: 1, moving: false, attacking: false, carrying: 0, walkPhase: 0 };
      residents.push(resident);
      resident.role = role(resident.id);
      return resident;
    }
    function setResidents(count) {
      residents.length = 0;
      for (let i = 0; i < count; i++) addResident();
      for (const resident of residents) resident.x = homeX(resident.id);
    }
    function clearActors() {
      monsters.length = 0; corpses.length = 0; residents.length = 0;
      nextId = 1; idleSeconds = 0;
    }
    function restore(value) {
      Object.assign(town, townState.normalizeTown(config, value) || townState.freshTown(config));
      clearActors();
      phase = town.health === 0 ? 'ruin' : 'alive';
      phaseRemaining = phase === 'ruin' ? config.ruinSeconds : 0;
      if (phase === 'alive') setResidents(config.residentCount + town.houses);
    }
    function reset() { restore(townState.freshTown(config)); }
    function resize(newWidth) {
      newWidth = Math.max(1, newWidth);
      const ratio = newWidth / width; width = newWidth;
      for (const resident of residents) resident.x = onGround(resident.x * ratio, 20);
      for (const monster of monsters) monster.x = onGround(monster.x * ratio, config.monsterSize);
      for (const corpse of corpses) corpse.x = onGround(corpse.x * ratio, config.monsterSize);
    }
    function spawn() {
      if (phase !== 'alive') return null;
      idleSeconds = 0;
      const health = config.monsterBaseHealth + config.monsterHealthPerLevel * level();
      if (monsters.length >= config.maxMonsters) {
        const target = monsters.reduce((a, b) => a.hp <= b.hp ? a : b);
        target.hp += health; target.maxHp += health;
        return target;
      }
      const monster = {
        id: nextId++, x: onGround(random() * width, config.monsterSize),
        fall: 0, hp: health, maxHp: health,
        glyph: choose(config.glyphs), color: choose(config.monsterColors),
        attacking: false, moving: false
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
      const deaths = Math.min(Number.MAX_SAFE_INTEGER, town.deaths + 1);
      Object.assign(town, { houses: 0, materials: 0, health: 0, deaths });
      clearActors();
      phase = 'ruin'; phaseRemaining = config.ruinSeconds;
    }
    function rebuild(dt) {
      phaseRemaining -= dt;
      if (phaseRemaining > 1e-9) return;
      if (phase === 'ruin') {
        phase = 'rebuilding'; phaseRemaining = config.rebuildSeconds; setResidents(1);
      } else {
        Object.assign(town, townState.freshTown(config, town.deaths));
        phase = 'alive'; phaseRemaining = 0; setResidents(config.residentCount); idleSeconds = 0;
      }
    }

    function step(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      if (phase !== 'alive') { rebuild(dt); return; }
      clock += dt;
      const hadMonsters = monsters.length > 0;
      for (const corpse of corpses) corpse.age = Math.min(config.corpseSettleSeconds, corpse.age + dt);
      // Fall, then move towards the village center.
      for (const monster of monsters) {
        monster.moving = false; monster.attacking = false;
        if (monster.fall < config.fallSeconds) {
          monster.fall = Math.min(config.fallSeconds, monster.fall + dt);
          continue;
        }
        move(monster, width / 2, config.monsterSpeed, dt, config.monsterSize / 2);
        monster.attacking = Math.abs(monster.x - width / 2) <= config.monsterSize / 2 + 0.01;
      }
      const grounded = monsters.filter((monster) => monster.fall >= config.fallSeconds);
      // Grounded threats damage the town; falling ones do not.
      town.health = Math.max(0, town.health - grounded.length * config.monsterDamagePerSecond * dt);
      if (town.health <= 1e-9) { destroyTown(); return; }

      const assigned = new Set(), damage = new Map();
      for (const resident of residents) {
        resident.attacking = false; resident.moving = false;
        if (routine(resident, dt)) continue;
        if (resident.carrying > 0) {
          move(resident, width / 2, config.residentSpeed, dt, config.collectRange);
          if (Math.abs(resident.x - width / 2) <= config.collectRange + 0.01) {
            town.materials = Math.min(Number.MAX_SAFE_INTEGER, town.materials + resident.carrying);
            resident.carrying = 0;
          }
        } else {
          const nearbyCorpse = nearestTo(corpses.filter((corpse) => corpse.age >= config.corpseSettleSeconds), resident.x);
          if (nearbyCorpse && Math.abs(nearbyCorpse.x - resident.x) <= config.collectRange) {
            pickUp(resident, nearbyCorpse);
          } else {
            const available = grounded.filter((monster) => !assigned.has(monster.id));
            const target = nearestTo(available.length ? available : grounded, resident.x);
            if (target) {
              assigned.add(target.id);
              if (target.x !== resident.x) resident.direction = Math.sign(target.x - resident.x);
              move(resident, target.x, config.residentSpeed * (resident.role === 'guard' ? 1.5 : 1), dt, config.attackRange);
              if (Math.abs(target.x - resident.x) <= config.attackRange + 0.01) {
                resident.attacking = true;
                damage.set(target.id, (damage.get(target.id) || 0) + config.residentDamagePerSecond * dt * (resident.role === 'guard' ? 3 : 1));
              }
            } else if (nearbyCorpse) {
              move(resident, nearbyCorpse.x, config.residentSpeed, dt, config.collectRange);
              if (Math.abs(nearbyCorpse.x - resident.x) <= config.collectRange + 0.01) pickUp(resident, nearbyCorpse);
            } else {
              move(resident, homeX(resident.id), config.residentSpeed, dt);
            }
          }
        }
        if (resident.moving || resident.attacking) resident.walkPhase += dt;
      }
      for (let i = monsters.length - 1; i >= 0; i--) {
        const monster = monsters[i];
        monster.hp = Math.max(0, monster.hp - (damage.get(monster.id) || 0));
        if (monster.hp <= 0.000001) { addCorpse(monster); monsters.splice(i, 1); }
      }

      if (hadMonsters || monsters.length) idleSeconds = 0;
      else {
        const previous = idleSeconds;
        idleSeconds += dt;
        const healingTime = Math.max(0, idleSeconds - config.recoveryDelay) - Math.max(0, previous - config.recoveryDelay);
        town.health = Math.min(maxHealth(), town.health + healingTime * config.recoveryPerSecond);
      }

      const cost = nextCost();
      if (cost !== null && town.materials >= cost && monsters.length < config.buildMonsterLimit) {
        town.materials -= cost; town.houses++;
        town.health = Math.min(maxHealth(), town.health + config.villageHealthPerHouse);
        addResident();
      }
    }
    function isBusy() {
      const cost = nextCost();
      return level() > 0 || phase !== 'alive' || monsters.length > 0 || corpses.length > 0 ||
        town.health < maxHealth() || (cost !== null && town.materials >= cost && monsters.length < config.buildMonsterLimit) ||
        residents.some((r) => r.carrying || r.attacking || r.moving || Math.abs(r.x - homeX(r.id)) > 0.01);
    }
    reset();
    return { town, residents, monsters, corpses, spawn, step, reset, restore, snapshot, resize, isBusy,
      maxHealth, level, era, spacing, tiled, nextCost, get phase() { return phase; }, get phaseRemaining() { return phaseRemaining; } };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createBattle };
  else globalThis.createVillageBattle = createBattle;
})();
