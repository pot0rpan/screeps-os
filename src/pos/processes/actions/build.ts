import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface BuildProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed target construction site ID */
  target: string;
}

export class BuildProcess extends Process {
  type: ProcessType = 'BUILD';
  data?: BuildProcessData;

  run() {
    if (!this.data) {
      this.complete = true;
      return;
    }

    const creep = Game.creeps[this.data.creep];
    const target = Game.getObjectById(
      unpackId<ConstructionSite>(this.data.target)
    );

    if (
      creep &&
      target &&
      creep.store.getUsedCapacity(RESOURCE_ENERGY) > 0 &&
      creep.pos.getRangeTo(target) <= 3
    ) {
      creep.build(target);
    } else {
      this.complete = true;
      this.resumeParent();
    }
  }
}
