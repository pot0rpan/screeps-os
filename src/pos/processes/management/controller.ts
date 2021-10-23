import { config } from 'config';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';
import { LifetimeUpgraderProcessData } from '../lifetime/upgrader';

export interface ControllerManagementProcessData extends ColonySubProcessData {
  /** Names of upgrader creeps */
  upgraders: string[];

  /** Name of a creep we have in the spawn queue */
  nextName?: string;

  /** Average energy available */
  avgEnergy?: number;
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

    if (this.shouldSpawnUpgrader()) {
      const creepName = this.spawnCreep(
        this.name,
        'upgrader',
        'upgrader',
        config.priority.UPGRADER - this.data.upgraders.length * 3,
        this.name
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
      this.colony.removeFromSpawnQueue(this.name);
    }
  }

  /** Returns total energy / tick for all upgraders */
  private workRate(): number {
    return this.data!.upgraders.reduce(
      (energyPerTick, name) =>
        energyPerTick + Game.creeps[name].getActiveBodyparts(WORK),
      0
    );
  }

  private energyAvailable(): number {
    let energy = 0;

    if (this.colony!.controllerLink) {
      energy +=
        this.colony!.controllerLink.store.getUsedCapacity(RESOURCE_ENERGY);
    } else if (this.colony!.controllerContainer) {
      energy +=
        this.colony!.controllerContainer.store.getUsedCapacity(RESOURCE_ENERGY);
    } else {
      const dropped = this.room()!.controller!.pos.findInRange(
        FIND_DROPPED_RESOURCES,
        4,
        { filter: res => res.resourceType === RESOURCE_ENERGY }
      );

      for (const res of dropped) {
        energy += res.amount;
      }
    }

    return energy;
  }

  // TODO: this sucks
  private shouldSpawnUpgrader(): boolean {
    const upgradesPerTick = this.workRate();
    const totalEnergyAvailable = this.energyAvailable();
    this.data!.avgEnergy = Math.round(
      ((this.data!.avgEnergy ?? 0) + totalEnergyAvailable) / 2
    );

    if (
      this.data!.avgEnergy - upgradesPerTick >
      upgradesPerTick / (this.data!.upgraders.length || 1)
    ) {
      const targetNum = Math.min(
        this.room()!.controller!.pos.getAdjacentPositions(3).length - 1,
        5
      );
      if (this.data!.upgraders.length < targetNum) {
        return true;
      }
    }

    return false;
  }
}
