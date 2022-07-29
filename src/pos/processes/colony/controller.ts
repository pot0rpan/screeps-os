import { config } from 'config';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeUpgraderProcessData } from '../lifetime/upgrader';
import {
  BUDGET_PRIORITY_HIGH,
  BUDGET_PRIORITY_LOW,
  BUDGET_PRIORITY_NONE,
  BUDGET_PRIORITY_NORMAL,
  ColonyBudgetPriority,
} from 'classes/Budget';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { cacheForTicks, cacheInHeap } from 'utils/cache';
import { creepsNeeded } from 'utils/calculations/bodyParts';
import { BodyTier, CreepBuilder } from 'classes/CreepBuilder';
import { clamp } from 'utils';

export interface ControllerManagementProcessData extends ColonySubProcessData {
  /** Names of upgrader creeps */
  upgraders: string[];

  /** Names of transporter creeps */
  transporters: string[];
}

/** Handles base planning, construction, and repairs */
export class ControllerManagementProcess extends ColonySubProcess<ControllerManagementProcessData> {
  type: ProcessType = 'CONTROLLER_MGMT';

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (!colonyProcess || colonyProcess!.complete || !this.colony) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.upgraders = this.data.upgraders.filter(name => Game.creeps[name]);
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    // Update energy priority
    let priority: ColonyBudgetPriority = BUDGET_PRIORITY_NORMAL;
    if (Memory.rooms[this.colony.roomName]?.defcon?.level) {
      priority = BUDGET_PRIORITY_NONE;
    } else if (this.colony.rcl === 8 || this.colony.constructionSites.length) {
      priority = BUDGET_PRIORITY_LOW;
    } else {
      priority = BUDGET_PRIORITY_HIGH;
    }
    this.setBudgetPriority('CONTROLLER', priority);

    const upgradePartsRemaining = this.upgradePartsNeeded();

    // Spawn upgrader if needed
    if (upgradePartsRemaining > 0 && !this.colony.room.memory.defcon?.level) {
      let tier: BodyTier = 0;
      let compound: MineralCompoundConstant | undefined;
      let parts: number = 0;

      if (this.colony.rcl < 3) {
        tier = -1;
      } else if (this.colony.terminal instanceof StructureTerminal) {
        const boost = this.getAvailableBoosts(
          'upgrader',
          'upgrade',
          upgradePartsRemaining
        ).find(boost => boost.tier === 3);

        if (boost) {
          tier = boost.tier;
          compound = boost.compound;
          parts = boost.parts;
        }
      }

      const creepName = this.spawnCreep(
        this.name + 'upgrader',
        'U',
        'upgrader',
        config.priority.UPGRADER - this.data.upgraders.length * 2,
        this.name,
        {
          limit: [WORK, upgradePartsRemaining],
          tier,
          boostCompounds: compound
            ? [[compound, parts * LAB_BOOST_MINERAL]]
            : undefined,
        }
      );

      if (creepName) {
        this.data.upgraders.push(creepName);
        this.kernel.spawnProcess<LifetimeUpgraderProcessData>(
          'UPGRADER',
          'lifetime-' + creepName,
          config.priority.UPGRADER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name + 'upgrader');
    }

    const shouldSpawn =
      (this.colony.rcl !== 1 || !this.data.transporters.length) &&
      !this.colony.controllerLink &&
      this.data.upgraders.length &&
      this.colony.budget.getBudget('CONTROLLER');

    // If no roads yet, or we're still building them
    const shouldSpawnBalanced =
      this.colony.rcl < config.constructionRcls[STRUCTURE_ROAD] ||
      (this.colony.rcl === config.constructionRcls[STRUCTURE_ROAD] &&
        this.colony.constructionSites.length);

    const carryPartsNeeded = shouldSpawn
      ? this.carryPartsNeeded(
          Math.min(this.upgradesPerTick(), this.getBudget('CONTROLLER')),
          this.data.transporters,
          this.colony.storage,
          this.colony.controllerContainer,
          { carryRatio: shouldSpawnBalanced ? 1 : 2 }
        )
      : 0;

    // Spawn transporter if needed
    if (shouldSpawn && carryPartsNeeded > 0) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'T',
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 3,
        this.name,
        { limit: [CARRY, carryPartsNeeded], tier: shouldSpawnBalanced ? -1 : 0 }
      );

      if (creepName) {
        this.data.transporters.push(creepName);
        this.kernel.spawnProcess<LifetimeTransporterProcessData>(
          'TRANSPORTER',
          'lifetime-' + creepName,
          config.priority.TRANSPORTER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
            targetType: 'controller',
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name + 'transporter');
    }
  }

  /** Returns total energy / tick for all upgraders */
  private upgradesPerTick(): number {
    return cacheInHeap(this.name + this.data.upgraders.toString(), () =>
      _.sum(this.data.upgraders, name =>
        Game.creeps[name].getActiveBodyparts(WORK)
      )
    );
  }

  /** Remaining upgrade parts to use full budget */
  private upgradePartsNeeded(): number {
    if (this.colony!.rcl === 8) {
      // Handle RCL 8, only need 15 parts
      return this.data.upgraders.length ? 0 : 15;
    } else if (this.colony!.rcl === 1) {
      // RCL 1 limit to 1 upgrader, since with 1 CARRY it can get to RCL 2 in 4 rounds
      // Then at RCL 2 budget priorities switch to favor construction 100%, this eases the switch
      return this.data.upgraders.length ? 0 : 2;
    } else if (
      this.colony!.room.energyCapacityAvailable <
        SPAWN_ENERGY_CAPACITY +
          EXTENSION_ENERGY_CAPACITY[2] *
            CONTROLLER_STRUCTURES[STRUCTURE_EXTENSION][2] &&
      this.colony!.census.get().BUILDER.length
    ) {
      // At early RCL 2 with not all extensions built, energy needs to go to construction instead
      return 0;
    }

    // Budget will get set to NONE when defcon, so return early to save CPU for defense
    const partsNeeded = this.getBudget('CONTROLLER');
    if (!partsNeeded) return 0;

    const maxPositions = cacheForTicks(
      this.name + 'upgradePartsNeeded',
      500,
      () =>
        (this.colony!.controllerLink
          ? this.colony!.controllerLink.pos.getAdjacentPositions(3)
          : this.colony!.controllerContainer instanceof StructureContainer
          ? this.colony!.controllerContainer.pos.getAdjacentPositions(3)
          : this.colony!.controller.pos.getAdjacentPositions(3)
        ).filter(pos => pos.inRangeTo(this.colony!.controller, 3)).length
    );

    if (this.data.upgraders.length >= maxPositions) return 0;

    const targetCreepNum = creepsNeeded(
      'upgrader',
      this.room()!.energyCapacityAvailable,
      WORK,
      partsNeeded
    );

    if (this.data.upgraders.length >= targetCreepNum) return 0;

    return clamp(
      partsNeeded - this.upgradesPerTick(),
      0,
      this.maxLinkThroughput()
    );
  }

  private maxLinkThroughput(): number {
    const link = this.colony!.controllerLink;
    if (!link) return Infinity;

    const centerLinkPos =
      this.colony!.centerLink?.pos ||
      this.colony!.roomPlanner.plans?.link?.[0] ||
      this.colony!.roomPlanner.bunkerCenter;

    const dist = centerLinkPos ? link.pos.getRangeTo(centerLinkPos) : 25;

    return Math.floor((LINK_CAPACITY * (1 - LINK_LOSS_RATIO)) / dist);
  }
}
