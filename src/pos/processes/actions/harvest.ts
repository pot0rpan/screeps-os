import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface HarvestProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed source ID */
  source: string;
}

export class HarvestProcess extends Process<HarvestProcessData> {
  type: ProcessType = 'HARVEST';

  run() {
    const creep = Game.creeps[this.data.creep];

    if (!creep) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (creep.store.getFreeCapacity() === 0) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    const source = Game.getObjectById(unpackId<Source>(this.data.source));

    if (!source || !creep.pos.isNearTo(source)) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (source.energy) {
      creep.harvest(source);

      if (
        creep.store.getFreeCapacity(RESOURCE_ENERGY) <
        creep.getActiveBodyparts(WORK) * HARVEST_POWER
      ) {
        this.complete = true;
        this.resumeParent();
      }
    } else {
      this.suspend = source.ticksToRegeneration;
    }
  }
}
