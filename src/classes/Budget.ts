import { decayAmountPerTick } from 'utils';
import { cacheForTicks, cacheInTick } from 'utils/cache';
import { bodyCostPerTick } from 'utils/calculations/energy';
import { Colony } from './Colony';

export type ColonyBudgetKey = 'CONTROLLER' | 'CONSTRUCTION' | 'DEFENSE';

export type ColonyBudgetPriorities = {
  [key in ColonyBudgetKey]: ColonyBudgetPriority;
};

type ColonyBudgets = {
  [key in ColonyBudgetKey]: number;
};

export type ColonyBudgetPriority =
  | typeof BUDGET_PRIORITY_NONE
  | typeof BUDGET_PRIORITY_LOW
  | typeof BUDGET_PRIORITY_NORMAL
  | typeof BUDGET_PRIORITY_HIGH;

export const BUDGET_PRIORITY_NONE = 0;
export const BUDGET_PRIORITY_LOW = 0.5;
export const BUDGET_PRIORITY_NORMAL = 1;
export const BUDGET_PRIORITY_HIGH = 2;

export class Budget {
  colony: Colony;

  private BUDGET_MOD_INC = 0.001;
  private BUDGET_MOD_MIN = 0;
  private BUDGET_MOD_MAX = 1;

  constructor(colony: Colony) {
    this.colony = colony;

    // Account for early rcl inconsistencies
    // Better to use too little consistently than bounce between too litte and too much
    if (this.colony.rcl < 4) {
      this.BUDGET_MOD_MAX = 0.8;
    }
  }

  /** Get total energy available per tick */
  public getTotalEnergy(): number {
    return cacheInTick(this.colony.roomName + '_budget_getTotalEnergy', () => {
      const storage = this.colony.storage;
      const numHarvesters = this.colony.census.get().HARVESTER.length;

      let sourceEnergyPerTick =
        this.colony.sources.reduce(
          (total, source) =>
            total + (source instanceof Source ? source.energyCapacity : 0),
          0
        ) / ENERGY_REGEN_TIME;

      // Account for possibly not harvesting all energy per tick at low RCL
      if (this.colony.rcl <= 2) {
        sourceEnergyPerTick = Math.min(
          this.colony.census
            .get()
            .HARVESTER.reduce(
              (energyPerTick, name) =>
                energyPerTick +
                (Game.creeps[name]?.getActiveBodyparts(WORK) || 0),
              0
            ) * HARVEST_POWER,
          sourceEnergyPerTick
        );
      }

      // Account for energy decay when no storage/containers
      if (storage instanceof RoomPosition) {
        // Subtract exact decay amount of dropped resources near storage pos
        const droppedDecay = _.sum(
          storage.findInRange(FIND_DROPPED_RESOURCES, 1, {
            filter: res => res.resourceType === RESOURCE_ENERGY,
          }),
          res => decayAmountPerTick(res.amount)
        );

        sourceEnergyPerTick -= droppedDecay;

        // Assume we don't have containers yet either,
        // which means energy decays min of 1 e/t per harvester pile
        sourceEnergyPerTick -= numHarvesters;

        // Same for controller
        sourceEnergyPerTick -= 1;
      }

      return sourceEnergyPerTick;
    });
  }

  private get budgetMod(): number {
    if (Memory.POS.colonies[this.colony.roomName].budgetMod === undefined) {
      this.budgetMod = 1;
    }
    return Memory.POS.colonies[this.colony.roomName].budgetMod;
  }

  private set budgetMod(mod: number) {
    Memory.POS.colonies[this.colony.roomName].budgetMod = mod;
  }

  public targetEnergyStorage(): number {
    return this.colony.room.energyCapacityAvailable * this.colony.rcl * 1.5;
  }

  /** Adjust budget based on current storage */
  public getAdjustedTotalEnergy(): number {
    // This must be cached for the tick or we increment every time a budget is requested
    return cacheInTick(
      this.colony.roomName + '_budget_getAdjustedTotalEnergy',
      () => {
        const energyPerTick = this.getTotalEnergy();
        const storage = this.colony.storage;

        if (!storage) return energyPerTick;

        let storedEnergy = 0;

        if (storage instanceof StructureStorage) {
          storedEnergy = storage.store.getUsedCapacity(RESOURCE_ENERGY);
        } else if (storage instanceof RoomPosition) {
          storedEnergy = _.sum(
            storage.findInRange(FIND_DROPPED_RESOURCES, 1, {
              filter: res => res.resourceType === RESOURCE_ENERGY,
            }),
            'amount'
          );
        }

        // Move budgetMod
        if (storedEnergy < this.targetEnergyStorage()) {
          this.budgetMod = Math.max(
            this.budgetMod - this.BUDGET_MOD_INC,
            this.BUDGET_MOD_MIN
          );
        } else {
          // Limit max budget so we can save some extra energy
          this.budgetMod = Math.min(
            this.budgetMod + this.BUDGET_MOD_INC,
            this.BUDGET_MOD_MAX
          );
        }

        return Math.round(energyPerTick * this.budgetMod);
      }
    );
  }

  /** Get budget priorities */
  public getBudgetPriorities(): ColonyBudgetPriorities {
    const priorities = Memory.POS.colonies[this.colony.roomName].budget;

    // If under attack override all non-essential budgets to max of LOW
    if (priorities['DEFENSE'] === BUDGET_PRIORITY_HIGH) {
      for (const key in priorities) {
        if ((key as ColonyBudgetKey) !== 'DEFENSE') {
          priorities[key as ColonyBudgetKey] = Math.min(
            BUDGET_PRIORITY_LOW,
            priorities[key as ColonyBudgetKey]
          ) as ColonyBudgetPriority;
        }
      }
    }

    return priorities;
  }

  /** Energy / tick spent spawning the current living creeps */
  private energyUsedSpawning(): number {
    return cacheForTicks(
      this.colony.roomName + '_budget_energyUsedSpawning',
      20,
      () =>
        _.sum(Object.values(this.colony.census.get()), roleCreeps =>
          _.sum(roleCreeps, name => {
            const creep = Game.creeps[name];
            if (!creep) return 0;
            if ((creep.ticksToLive || Infinity) < creep.body.length) {
              return 0;
            }

            return bodyCostPerTick(creep);
          })
        )
    );
  }

  /** Get actual calculated budgets */
  public getBudgets(): ColonyBudgets {
    return cacheInTick(this.colony.roomName + '_budget_getBudgets', () => {
      const energyPerTick = Math.max(
        this.getAdjustedTotalEnergy() - this.energyUsedSpawning(),
        0
      );

      const priorities = this.getBudgetPriorities();

      const numParts = _.sum(Object.values(priorities));
      const energyPerPart = Math.round(energyPerTick / numParts);

      const budgets: Partial<ColonyBudgets> = {};

      // Calculate actual budget amounts
      for (const key in priorities) {
        budgets[key as ColonyBudgetKey] =
          energyPerPart * priorities[key as ColonyBudgetKey];
      }

      return budgets as ColonyBudgets;
    });
  }

  /** Get actual calculated budget of energy/tick for the manager type */
  public getBudget(key: ColonyBudgetKey) {
    return this.getBudgets()[key];
  }

  /** Set priority level for a manager type */
  public setBudgetPriority(
    key: ColonyBudgetKey,
    priority: ColonyBudgetPriority
  ): void {
    Memory.POS.colonies[this.colony.roomName].budget[key] = priority;
  }
}
