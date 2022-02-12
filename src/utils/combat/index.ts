import { TravelToOptions } from 'utils/Traveler';

export function getMaxHeal(healers: Creep[], creep?: Creep): number {
  let totalHeal = 0;

  for (const healer of healers) {
    const range = creep ? creep.pos.getRangeTo(healer) : 1;
    if (range > 3) continue;

    const healParts = healer.getEffectiveBodyparts(
      HEAL,
      range <= 1 ? 'heal' : 'rangedHeal'
    );

    if (range <= 1) {
      totalHeal += HEAL_POWER * healParts;
    } else {
      totalHeal += RANGED_HEAL_POWER * healParts;
    }
  }

  return totalHeal;
}

const RANGED_MASS_ATTACK_POWER = { 1: 10, 2: 4, 3: 1 };

export function getMaxDamage(
  creeps: Creep[],
  target?: RoomPosition,
  rma = false
): number {
  let totalDamage = 0;

  for (const creep of creeps) {
    const range = target ? creep.pos.getRangeTo(target) : 1;
    if (range < 1 || range > 3) continue;

    const attackParts = creep.getEffectiveBodyparts(ATTACK, 'attack');
    const rangedParts = creep.getEffectiveBodyparts(
      RANGED_ATTACK,
      rma ? 'rangedMassAttack' : 'rangedAttack'
    );
    const dismantleParts = creep.getEffectiveBodyparts(WORK, 'dismantle');

    const rangedPower = rma
      ? RANGED_MASS_ATTACK_POWER[range as 1 | 2 | 3]
      : RANGED_ATTACK_POWER;

    if (range <= 1) {
      totalDamage += Math.max(
        ATTACK_POWER * attackParts,
        rangedPower * rangedParts,
        DISMANTLE_POWER * dismantleParts
      );
    } else if (range <= 3) {
      if (rangedParts) {
        totalDamage += rangedPower * rangedParts;
      }
    }
  }

  return totalDamage;
}

export function getMaxRepair(creeps: Creep[]): number {
  let totalRepair = 0;

  for (const creep of creeps) {
    totalRepair += creep.getEffectiveBodyparts(WORK, 'repair') * REPAIR_POWER;
  }

  return totalRepair;
}

// https://github.com/Arcath/screeps-fns/blob/master/src/tower-effectiveness-at-range/index.ts
/**
 * Calculate the effectiveness of a tower at the given range
 *
 * @param range The range to calculate effectiveness at e.g. `tower.pos.getRangeTo(target)`
 * @param max The power of the tower, e.g. `TOWER_POWER_ATTACK`
 */
function towerEffectivenessAtRange(range: number, max: number): number {
  if (range <= TOWER_OPTIMAL_RANGE) {
    return max;
  }
  if (range >= TOWER_FALLOFF_RANGE) {
    return max * (1 - TOWER_FALLOFF);
  }

  const towerFalloffPerTile =
    TOWER_FALLOFF / (TOWER_FALLOFF_RANGE - TOWER_OPTIMAL_RANGE);

  return max * (1 - (range - TOWER_OPTIMAL_RANGE) * towerFalloffPerTile);
}

export function getMaxTowerDamage(towers: StructureTower[], pos: RoomPosition) {
  return _.sum(towers, tower =>
    towerEffectivenessAtRange(tower.pos.getRangeTo(pos), TOWER_POWER_ATTACK)
  );
}

export function getMaxTowerHeal(towers: StructureTower[], pos: RoomPosition) {
  return _.sum(towers, tower =>
    towerEffectivenessAtRange(tower.pos.getRangeTo(pos), TOWER_POWER_HEAL)
  );
}

/** Pursue and attack a hostile creep, returns true if we actually attack */
export function pursueAttack(
  creep: Creep,
  hostile: Creep,
  travelOptions: TravelToOptions = {}
): boolean {
  // Pursue and attack
  if (creep.pos.isNearTo(hostile)) {
    creep.move(creep.pos.getDirectionTo(hostile));
    if (creep.getActiveBodyparts(ATTACK)) {
      creep.attack(hostile);
      return true;
    } else {
      return false;
    }
  } else {
    creep.travelTo(hostile, Object.assign({ range: 1 }, travelOptions));
    return false;
  }
}

/** Heal any injured friendlies within range, but don't pursue, returns true if we actually heal */
export function healNearbyFriendlies(creep: Creep): boolean {
  const injuredFriendlies = creep.pos.findInRange(FIND_MY_CREEPS, 3, {
    filter: crp => crp.name !== creep.name,
  });

  if (!injuredFriendlies.length) return false;

  const mostInjured = _.min(injuredFriendlies, 'hits');

  if (creep.pos.isNearTo(mostInjured)) {
    creep.heal(mostInjured);
  } else {
    creep.rangedHeal(mostInjured);
  }

  return true;
}

export function findTarget(startPos: RoomPosition) {}
