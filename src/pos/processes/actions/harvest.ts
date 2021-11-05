import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface HarvestProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed source ID */
  source: string;
}

export class HarvestProcess extends Process {
  type: ProcessType = 'HARVEST';
  data?: HarvestProcessData;

  run() {
    if (!this.data) {
      this.complete = true;
      this.resumeParent();
      return;
    }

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
    } else {
      this.suspend = source.ticksToRegeneration;
    }
  }
}
