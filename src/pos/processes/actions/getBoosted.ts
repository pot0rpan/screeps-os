import { Process } from 'pos/os/Process';
import { unpackId } from 'utils/packrat';
import { ProcessData, ProcessType } from '..';

export interface GetBoostedProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed lab ID */
  lab: string;
}

export class GetBoostedProcess extends Process<GetBoostedProcessData> {
  type: ProcessType = 'GET_BOOSTED';

  run() {
    const creep = Game.creeps[this.data.creep];
    const lab = Game.getObjectById(unpackId<StructureLab>(this.data.lab));

    if (!creep || !lab) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (creep.pos.isNearTo(lab)) {
      if (lab.boostCreep(creep) === OK) {
        this.kernel.data.empire
          .getColony(creep.memory.homeRoom)
          ?.alchemy.markBoostRequestAsComplete(
            creep.name,
            lab.mineralType as MineralCompoundConstant
          );
      }

      this.complete = true;
      this.resumeParent();
    } else {
      creep.travelTo(lab, { range: 1 });
    }
  }
}
