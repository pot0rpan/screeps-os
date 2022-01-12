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
import { cacheInHeap } from 'utils/cache';
import { creepsNeeded } from 'utils/calculations/bodyParts';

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
    } else if (this.colony.rcl === 8) {
      priority = BUDGET_PRIORITY_LOW;
    } else if (this.colony.constructionSites.length) {
      priority = BUDGET_PRIORITY_LOW;
    } else {
      priority = BUDGET_PRIORITY_HIGH;
    }
    this.setBudgetPriority('CONTROLLER', priority);

    const upgradePartsRemaining = this.upgradePartsNeeded();

    // Spawn upgrader if needed
    if (upgradePartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'upgrader',
        'U',
        'upgrader',
        config.priority.UPGRADER - this.data.upgraders.length * 3,
        this.name,
        { limit: [WORK, upgradePartsRemaining] }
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
      !this.colony.controllerLink &&
      this.carryPartsNeeded(
        Math.max(this.upgradesPerTick(), this.getBudget('CONTROLLER')),
        this.data.transporters,
        this.colony.storage,
        this.colony.controllerContainer
      );

    // Spawn transporter if needed
    if (shouldSpawn) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'T',
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 3,
        this.name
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
    // TODO: Count actual max based on positions around container
    if (this.data.upgraders.length >= 4) return 0;

    // Handle RCL 8, only need 15 parts
    if (this.colony!.rcl === 8) {
      return this.data.upgraders.length ? 0 : 15;
    }

    const partsNeeded = this.getBudget('CONTROLLER');

    const targetCreepNum = creepsNeeded(
      'upgrader',
      this.room()!.energyCapacityAvailable,
      WORK,
      partsNeeded
    );

    if (this.data.upgraders.length >= targetCreepNum) return 0;

    return Math.max(partsNeeded - this.upgradesPerTick(), 0);
  }
}
