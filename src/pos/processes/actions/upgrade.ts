import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface UpgradeProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed controller ID */
  target: string;
}

export class UpgradeProcess extends Process<UpgradeProcessData> {
  type: ProcessType = 'UPGRADE';

  run() {
    const creep = Game.creeps[this.data.creep];
    const target = Game.getObjectById(
      unpackId<StructureController>(this.data.target)
    );

    if (
      creep &&
      target &&
      creep.store.getUsedCapacity(RESOURCE_ENERGY) > 0 &&
      creep.pos.getRangeTo(target) <= 3
    ) {
      creep.upgradeController(target);

      if (
        creep.store.getUsedCapacity(RESOURCE_ENERGY) <=
        creep.getActiveBodyparts(WORK)
      ) {
        this.complete = true;
        this.resumeParent();
      }
    } else {
      this.complete = true;
      this.resumeParent();
    }
  }
}
