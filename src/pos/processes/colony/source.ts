import {
  Colony,
  SPAWN_STATE_NOT_FOUND,
  SPAWN_STATE_SPAWNING,
} from 'classes/Colony';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeHarvesterProcessData } from '../lifetime/harvester';
import { packPos, unpackId } from 'utils/packrat';

export interface SourceProcessData extends ColonySubProcessData {
  /** Packed source ID */
  source: string;

  /** Creep names */
  creeps: string[];

  /** Creep name of creep in spawn queue */
  nextName?: string;
}

export class SourceProcess extends ColonySubProcess {
  type: ProcessType = 'SOURCE';
  data: SourceProcessData | undefined;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (!colonyProcess || colonyProcess!.complete || !colonyProcess.colony) {
      this.complete = true;
      return;
    }

    // End process if no data
    if (!this.data) {
      this.complete = true;
      return;
    }

    const source = Game.getObjectById(unpackId<Source>(this.data.source));

    // Probably just lost room vision, wait
    if (!source) {
      return;
    }

    // Remove dead creeps
    this.data.creeps = this.data.creeps.filter(name => Game.creeps[name]);

    if (this.workRate() < source.energyCapacity / ENERGY_REGEN_TIME) {
      // We need more creeps at this source, spawn one if we can

      // Make sure there are enough open spots around it
      if (this.data.creeps.length < source.pos.getAdjacentPositions(1).length)
        this.spawnCreep(colonyProcess.colony, {
          creep: this.data.nextName!,
          source: this.data.source,
          sourcePos: packPos(source.pos),
        });
    }
  }

  /** Calculates the energy/tick that our creeps are extracting from this source */
  workRate(): number {
    return this.data!.creeps.reduce(
      (ept, creepName) =>
        ept + Game.creeps[creepName].getActiveBodyparts(WORK) * HARVEST_POWER,
      0
    );
  }

  spawnCreep(colony: Colony, data: LifetimeHarvesterProcessData): void {
    // If not queued, queue it
    if (colony.checkSpawnQueue(this.name) === SPAWN_STATE_NOT_FOUND) {
      this.logger.debug(this, 'adding harvester to spawn queue');

      const creepName = this.data!.source + (Game.time % 10000);

      colony.addToSpawnQueue(this.name, 'harvester', creepName, 80, this.name);
      this.data!.nextName = creepName;
      return;
    }

    // Queued, check if waiting or spawning
    if (colony.checkSpawnQueue(this.name) === SPAWN_STATE_SPAWNING) {
      if (
        this.data?.nextName &&
        !this.data.creeps.includes(this.data.nextName)
      ) {
        this.logger.debug(
          this,
          this.data.nextName,
          'is spawning, starting lifetime process'
        );
        // Haven't added to list yet
        this.data.creeps.push(this.data.nextName);
        this.kernel.spawnProcess<LifetimeHarvesterProcessData>(
          'HARVESTER',
          'lifetime-' + this.data.nextName,
          80,
          data,
          this.name
        );
      }
    }
  }
}
