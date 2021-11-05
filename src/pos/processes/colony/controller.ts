import { config } from 'config';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeUpgraderProcessData } from '../lifetime/upgrader';
import { BUDGET_PRIORITY_HIGH, BUDGET_PRIORITY_NORMAL } from 'classes/Budget';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { cacheInHeap } from 'utils/cache';

export interface ControllerManagementProcessData extends ColonySubProcessData {
  /** Names of upgrader creeps */
  upgraders: string[];

  /** Names of transporter creeps */
  transporters: string[];
}

/** Handles base planning, construction, and repairs */
export class ControllerManagementProcess extends ColonySubProcess {
  type: ProcessType = 'CONTROLLER_MGMT';
  data: ControllerManagementProcessData | undefined;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.data
    ) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.upgraders = this.data.upgraders.filter(name => Game.creeps[name]);
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    // Update energy priority
    if ((this.room()?.controller?.ticksToDowngrade ?? Infinity) < 5000) {
      this.setBudgetPriority('CONTROLLER', BUDGET_PRIORITY_HIGH);
    } else {
      this.setBudgetPriority('CONTROLLER', BUDGET_PRIORITY_NORMAL);
    }

    const upgradePartsRemaining = this.upgradePartsNeeded();

    // Spawn upgrader if needed
    if (upgradePartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'upgrader',
        'upgrader',
        'upgrader',
        config.priority.UPGRADER - this.data.upgraders.length * 3,
        this.name,
        [WORK, upgradePartsRemaining]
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

    const carryPartsRemaining = this.carryPartsNeeded(
      this.upgradesPerTick(),
      this.data.transporters,
      this.colony.storage,
      this.colony.controllerContainer
    );

    // Spawn transporter if needed
    if (carryPartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'transporter-controller',
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 3,
        this.name,
        [CARRY, carryPartsRemaining]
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
    return cacheInHeap(this.name + this.data!.upgraders.toString(), () =>
      _.sum(this.data!.upgraders, name =>
        Game.creeps[name].getActiveBodyparts(WORK)
      )
    );
  }

  /** Remaining upgrade parts to use full budget */
  private upgradePartsNeeded(): number {
    return Math.ceil(
      this.getBudget(
        'CONTROLLER',
        this.data!.upgraders.concat(this.data!.transporters)
      ) - this.upgradesPerTick()
    );
  }
}
