/** Heal squad intelligently, returns false if we can't fully heal and should retreat */
export function healSquad(creeps: Creep[]): boolean {
  if (!creeps.length) return true;

  const injuredCreeps = creeps.filter(creep => creep.hits < creep.hitsMax);

  // Preheal if none injured
  if (!injuredCreeps.length) {
    for (const creep of creeps) {
      creep.heal(creep);
    }
    return true;
  }

  let injured = injuredCreeps.shift();
  let heals = 0;

  for (const creep of creeps) {
    if (!injured) {
      creep.heal(creep);
      continue;
    }

    if (creep.pos.isNearTo(injured)) {
      creep.heal(injured);
      heals += creep.getEffectiveBodyparts(HEAL, HEAL) * HEAL_POWER;
    } else if (creep.pos.inRangeTo(injured, 3)) {
      creep.rangedHeal(injured);
      heals += creep.getEffectiveBodyparts(HEAL, HEAL) * RANGED_HEAL_POWER;
    }

    if (injured.hits + heals >= injured.hitsMax) {
      injured = injuredCreeps.shift();
      heals = 0;
    }
  }

  return injuredCreeps.length === 0;
}
