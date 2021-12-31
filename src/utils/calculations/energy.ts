import { cacheInHeap } from 'utils/cache';

/**
 * Get energy it would cost to spawn this body.
 * Takes Creep, Creep name, or body part array
 */
export function bodyCost(creep: Creep | string | BodyPartConstant[]): number {
  return cacheInHeap('bodyCost_' + creep.toString(), () => {
    if (typeof creep === 'string') creep = Game.creeps[creep];

    if (creep instanceof Creep) {
      return _.sum(creep.body, part => BODYPART_COST[part.type]);
    } else if (Array.isArray(creep)) {
      return _.sum(creep, part => BODYPART_COST[part]);
    }

    return 0;
  });
}

/**
 * Get energy / tick this creep takes over its lifetime.
 * Assumes creep will be replaced the same tick it dies, so lifetimes are `(1500 | 600) - bodySize * 3`
 */
export function bodyCostPerTick(creep: Creep | string): number {
  return cacheInHeap('bodyCostPerTick_' + creep, () => {
    if (!(creep instanceof Creep)) creep = Game.creeps[creep];
    if (!creep) return 0;

    let bodyCost = 0;
    let lifetime: number = CREEP_LIFE_TIME;

    for (const part of creep.body) {
      bodyCost += BODYPART_COST[part.type];
      if (part.type === CLAIM) lifetime = CREEP_CLAIM_LIFE_TIME;
    }

    lifetime -= creep.body.length * 3;

    return bodyCost / lifetime;
  });
}
