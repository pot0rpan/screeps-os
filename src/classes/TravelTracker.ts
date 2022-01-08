const travelTicksCache: { [creepName: string]: number } = {};

function calculateCreepBirth(creep: Creep): number {
  const lifetime = creep.getActiveBodyparts(CLAIM)
    ? CREEP_CLAIM_LIFE_TIME
    : CREEP_LIFE_TIME;
  return Game.time - (lifetime - creep.ticksToLive!);
}

/**
 * Record and access ticks it took a creep to reach its destination, for pre-spawning.
 * Make sure the creep is actually using this to record its travel time when checking.
 * Only cached in heap, so all data is lost on a global reset and will instead return 0.
 */
export abstract class TravelTracker {
  /** Records ticks since creep birth */
  public static creepReachedDestination(creep: Creep): void {
    if (!travelTicksCache[creep.name]) {
      travelTicksCache[creep.name] = Game.time - calculateCreepBirth(creep);
    }
  }

  /** Get travel ticks, or 0 if the creep never recorded their travel time */
  public static getTravelTime(creepName: string): number {
    return travelTicksCache[creepName] || 0;
  }
}

declare var global: any;
global.TravelTracker = TravelTracker;
global.calculateCreepBirth = calculateCreepBirth;
