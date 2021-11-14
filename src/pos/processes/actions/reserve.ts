import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface ReserveProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed controller ID */
  controller: string;
}

export class ReserveProcess extends Process<ReserveProcessData> {
  type: ProcessType = 'RESERVE';

  run() {
    const creep = Game.creeps[this.data.creep];
    const controller = Game.getObjectById(
      unpackId<StructureController>(this.data.controller)
    );

    if (creep && controller && creep.pos.isNearTo(controller)) {
      creep.reserveController(controller);
    } else {
      this.complete = true;
      this.resumeParent();
    }
  }
}
