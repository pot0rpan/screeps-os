import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeHarvesterProcessData } from '../lifetime/harvester';
import { packPos, unpackId } from 'utils/packrat';
import { config } from 'config';

export interface SourceProcessData extends ColonySubProcessData {
  /** Packed source ID */
  source: string;

  /** Creep names */
  creeps: string[];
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
      if (this.data.creeps.length < source.pos.getAdjacentPositions(1).length) {
        const creepName = this.spawnCreep(
          this.name,
          'harvester-' + this.data.source,
          'harvester',
          config.priority.HARVESTER - this.data.creeps.length,
          this.name
        );

        if (creepName) {
          this.data.creeps.push(creepName);
          this.kernel.spawnProcess<LifetimeHarvesterProcessData>(
            'HARVESTER',
            'lifetime-' + creepName,
            config.priority.HARVESTER,
            {
              colonyProcess: this.data.colonyProcess,
              creep: creepName,
              source: this.data.source,
              sourcePos: packPos(source.pos),
            },
            this.name
          );
        }
      }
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
}
