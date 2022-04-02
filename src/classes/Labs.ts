import { cacheInTick } from 'utils/cache';
import { Colony } from './Colony';

export type T3Compound =
  | RESOURCE_CATALYZED_UTRIUM_ACID
  | RESOURCE_CATALYZED_UTRIUM_ALKALIDE
  | RESOURCE_CATALYZED_KEANIUM_ACID
  | RESOURCE_CATALYZED_KEANIUM_ALKALIDE
  | RESOURCE_CATALYZED_LEMERGIUM_ACID
  | RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE
  | RESOURCE_CATALYZED_ZYNTHIUM_ACID
  | RESOURCE_CATALYZED_ZYNTHIUM_ALKALIDE
  | RESOURCE_CATALYZED_GHODIUM_ACID
  | RESOURCE_CATALYZED_GHODIUM_ALKALIDE;

export interface LabReaction {
  ingredient1: ResourceConstant;
  ingredient2: ResourceConstant;
  output: MineralCompoundConstant;
  amount: number;
}

export interface ColonyAlchemyMemory {
  reaction?: LabReaction;
  boosts: BoostRequest[];
}

interface BoostRequest {
  compound: MineralCompoundConstant;

  /** Total resource amount needed, not num parts */
  amount: number;

  /** Creep name */
  creep: string;

  /** Assigned once the request starts getting handled by Alchemist */
  lab?: Id<StructureLab>;

  _tick: number;
}

export type BoostType =
  | 'upgrade'
  | 'heal'
  | 'ranged_attack'
  | 'tough'
  | 'move'
  | 'attack'
  | 'harvest';

export const BOOST_TYPE_PART: Record<BoostType, BodyPartConstant> = {
  upgrade: WORK,
  heal: HEAL,
  ranged_attack: RANGED_ATTACK,
  tough: TOUGH,
  move: MOVE,
  attack: ATTACK,
  harvest: WORK,
};

// Compounds for each tier of boost action type
export const BOOST_TYPE_COMPOUNDS: Record<
  BoostType,
  MineralCompoundConstant[]
> = {
  upgrade: [
    RESOURCE_CATALYZED_GHODIUM_ACID,
    RESOURCE_GHODIUM_ACID,
    RESOURCE_GHODIUM_HYDRIDE,
  ],
  attack: [
    RESOURCE_CATALYZED_UTRIUM_ACID,
    RESOURCE_UTRIUM_ACID,
    RESOURCE_UTRIUM_HYDRIDE,
  ],
  heal: [
    RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE,
    RESOURCE_LEMERGIUM_ALKALIDE,
    RESOURCE_LEMERGIUM_OXIDE,
  ],
  ranged_attack: [
    RESOURCE_CATALYZED_KEANIUM_ALKALIDE,
    RESOURCE_KEANIUM_ALKALIDE,
    RESOURCE_KEANIUM_OXIDE,
  ],
  tough: [
    RESOURCE_CATALYZED_GHODIUM_ALKALIDE,
    RESOURCE_GHODIUM_ALKALIDE,
    RESOURCE_GHODIUM_OXIDE,
  ],
  move: [
    RESOURCE_CATALYZED_ZYNTHIUM_ALKALIDE,
    RESOURCE_ZYNTHIUM_ALKALIDE,
    RESOURCE_ZYNTHIUM_OXIDE,
  ],
  harvest: [
    // RESOURCE_CATALYZED_UTRIUM_ALKALIDE,
    // RESOURCE_UTRIUM_ALKALIDE,
    RESOURCE_UTRIUM_OXIDE,
  ],
};

export function isTier3(
  compound: MineralCompoundConstant
): compound is T3Compound {
  return compound.length === 5;
}

export class Alchemy {
  private colony: Colony;

  private REQUEST_TIMEOUT = 150 * 10; // Wait for min 10 creeps to spawn before removing

  constructor(colony: Colony) {
    this.colony = colony;
  }

  private get memory(): ColonyAlchemyMemory {
    if (!Memory.POS.colonies[this.colony.roomName].lab) {
      Memory.POS.colonies[this.colony.roomName].lab = { boosts: [] };
    }
    return Memory.POS.colonies[this.colony.roomName].lab!;
  }

  public getCurrentReaction(): LabReaction | undefined {
    return this.memory.reaction;
  }

  public setCurrentReaction(newReaction: LabReaction | undefined): void {
    this.memory.reaction = newReaction;
  }

  /** Will be handled ASAP, should only be called once a creep is actually spawning */
  public addBoostRequest(
    creep: string,
    compound: MineralCompoundConstant,
    amount: number
  ): void {
    this.memory.boosts.push({ creep, compound, amount, _tick: Game.time });
  }

  /**
   * Remove boost request for this creep and compound.
   * Should be called the same tick a creep gets boosted.
   */
  public markBoostRequestAsComplete(
    creep: string,
    compound: MineralCompoundConstant
  ): void {
    this.memory.boosts = this.memory.boosts.filter(
      req => req.creep !== creep || req.compound !== compound
    );
  }

  /** Get the first N boost requests */
  public getBoostQueue(): BoostRequest[] {
    cacheInTick(this + '_getBoostQueue_clean', () => {
      this.memory.boosts = this.memory.boosts.filter(
        req => Game.time - req._tick < this.REQUEST_TIMEOUT
      );
    });
    return this.memory.boosts.filter(
      req => Game.time - req._tick < this.REQUEST_TIMEOUT
    );
  }

  /** Get boosts we have enough resources for, sorted T3-T1 */
  public getAvailableBoosts(type: BoostType): {
    tier: 1 | 3;
    compound: MineralCompoundConstant;
    maxParts: number;
  }[] {
    const terminal = this.colony.terminal;
    if (!(terminal instanceof StructureTerminal)) return [];

    const reservedResources: Partial<Record<MineralCompoundConstant, number>> =
      {};
    for (const queueItem of this.colony.memory.spawnQueue) {
      for (const [compound, amount] of queueItem.boostCompounds || []) {
        if (!reservedResources[compound]) {
          reservedResources[compound] = 0;
        }
        reservedResources[compound]! += amount;
      }
    }

    const boosts: {
      tier: 1 | 3;
      compound: MineralCompoundConstant;
      maxParts: number;
    }[] = [];

    const compounds = BOOST_TYPE_COMPOUNDS[type];

    const tiersToCheck = [1, 3];

    for (const tier of tiersToCheck) {
      const compound = compounds[3 - tier]; // t3 index 0, t2 index 1, t1 index 2

      boosts.push({
        tier: tier as 1 | 3,
        compound,
        maxParts: Math.floor(
          (terminal.store[compound] - (reservedResources[compound] || 0)) /
            LAB_BOOST_MINERAL
        ),
      });
    }

    return boosts;
  }
}
