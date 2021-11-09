import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';
import { isDamaged } from 'utils/structure';

export interface RepairProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed target structure ID */
  target: string;
}

export class RepairProcess extends Process<RepairProcessData> {
  type: ProcessType = 'REPAIR';

  run() {
    const creep = Game.creeps[this.data.creep];
    const target = Game.getObjectById(unpackId<Structure>(this.data.target));

    if (
      creep &&
      target &&
      creep.store.getUsedCapacity(RESOURCE_ENERGY) > 0 &&
      creep.pos.inRangeTo(target, 3) &&
      isDamaged(target)
    ) {
      creep.repair(target);
    } else {
      this.complete = true;
      this.resumeParent();
    }
  }
}
