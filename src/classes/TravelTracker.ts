function calculateCreepBirth(creep: Creep): number {
  const lifetime = creep.getActiveBodyparts(CLAIM)
    ? CREEP_CLAIM_LIFE_TIME
    : CREEP_LIFE_TIME;
  return Game.time - (lifetime - creep.ticksToLive!);
}

declare global {
  interface CreepMemory {
    _travelTicks?: number;
  }
}

/**
 * Record and access ticks it took a creep to reach its destination, for pre-spawning.
 * Make sure the creep is actually using this to record its travel time when checking.
 */
export abstract class TravelTracker {
  /** Records ticks since creep birth */
  public static creepReachedDestination(creep: Creep): void {
    if (!Memory.creeps[creep.name]._travelTicks) {
      Memory.creeps[creep.name]._travelTicks =
        Game.time - calculateCreepBirth(creep);
    }
  }

  /** Get travel ticks, or 0 if the creep never recorded their travel time */
  public static getTravelTime(creepName: string): number {
    return Memory.creeps[creepName]?._travelTicks || 0;
  }
}

declare var global: any;
global.TravelTracker = TravelTracker;
global.calculateCreepBirth = calculateCreepBirth;
