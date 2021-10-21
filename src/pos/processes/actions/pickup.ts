import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface PickupProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed resource ID */
  id: string;
}

export class PickupProcess extends Process {
  type: ProcessType = 'PICKUP';
  data?: PickupProcessData;

  run() {
    if (this.data) {
      const creep = Game.creeps[this.data.creep];
      const resource = Game.getObjectById(unpackId<Resource>(this.data.id));

      if (creep && resource) {
        creep.pickup(resource);
      }
    }

    this.complete = true;
  }
}
