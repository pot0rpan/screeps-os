import { cacheForTicks, cacheInTick } from 'utils/cache';
import { bodyCostPerTick } from 'utils/calculations/energy';
import { Colony } from './Colony';
import { CreepType } from './CreepBuilder';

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

  private BUDGET_MOD_INC = 0.002;
  private BUDGET_MOD_DEC = 0.003;
  private BUDGET_MOD_MIN = 0;
  private BUDGET_MOD_MAX = 1;

  constructor(colony: Colony) {
    this.colony = colony;
  }

  /** Get total energy available per tick */
  public getTotalEnergy(): number {
    return cacheInTick(this.colony.roomName + '_budget_getTotalEnergy', () => {
      const storage = this.colony.storage;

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
        // Subtract rough decay amount of dropped resources near storage pos,
        // assuming 3 piles of < 1000
        let droppedDecay = 3;

        // Harvester decay
        for (const source of this.colony.sources) {
          if (!this.colony.sourceContainer(source.id)) {
            droppedDecay += 2;
          }
        }

        // Assume 2 piles of energy by controller
        if (!this.colony.controllerContainer) {
          droppedDecay += 2;
        }

        sourceEnergyPerTick -= droppedDecay;

        // Add some to budget to use up any excess
        const dropped = storage.findInRange(FIND_DROPPED_RESOURCES, 1, {
          filter: { resourceType: RESOURCE_ENERGY },
        });

        if (dropped.length) {
          const amount = _.sum(dropped, 'amount');

          if (amount > this.maxEnergyStorage()) {
            sourceEnergyPerTick += Math.round(
              (amount - this.maxEnergyStorage()) / 5_000
            );
          }
        }
      } else if (
        storage instanceof StructureStorage &&
        storage.store.getUsedCapacity(RESOURCE_ENERGY) > this.maxEnergyStorage()
      ) {
        // Add the amount needed to use up all excess within N ticks
        sourceEnergyPerTick += Math.round(
          (storage.store.getUsedCapacity(RESOURCE_ENERGY) -
            this.maxEnergyStorage()) /
            5_000
        );
      }

      return Math.max(sourceEnergyPerTick, 0);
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

  public maxEnergyStorage(): number {
    return this.targetEnergyStorage() * 3;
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
        if (this.colony.rcl === 1) {
          this.budgetMod = this.BUDGET_MOD_MAX;
        } else if (storedEnergy < this.targetEnergyStorage()) {
          this.budgetMod = Math.max(
            this.budgetMod - this.BUDGET_MOD_DEC,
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
  public energyUsedSpawning(): number {
    return cacheForTicks(
      this.colony.roomName + '_budget_energyUsedSpawning',
      20,
      () =>
        // Add 1 energy per tick to account for average reserver cost per outpost
        this.colony.outpostNames.length +
        _.sum(
          Object.entries(this.colony.census.get()),
          ([role, roleCreeps]) => {
            // Skip reserver cost since it's already added above
            if ((role as CreepType) === 'reserver') {
              return 0;
            }

            return _.sum(roleCreeps, name => {
              const creep = Game.creeps[name];
              if (!creep) return 0;
              if ((creep.ticksToLive || Infinity) < creep.body.length) {
                return 0;
              }

              return bodyCostPerTick(creep);
            });
          }
        )
    );
  }

  /** Get actual calculated budgets */
  public getBudgets(): ColonyBudgets {
    return cacheInTick(this.colony.roomName + '_budget_getBudgets', () => {
      const energyPerTick = Math.max(
        Math.round(
          this.getAdjustedTotalEnergy() - this.energyUsedSpawning() * 1.1
        ),
        0
      );

      const priorities = this.getBudgetPriorities();

      const numParts = _.sum(Object.values(priorities));
      const energyPerPart =
        numParts > 0 ? Math.round(energyPerTick / numParts) : 0;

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
