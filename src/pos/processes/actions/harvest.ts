import { Process } from 'pos/Process';
import { unpackId } from 'utils/packrat';
import { ProcessData, ProcessType } from '..';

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

    const source = Game.getObjectById(unpackId(this.data.source) as Id<Source>);

    if (!source) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    creep.harvest(source);
  }
}
