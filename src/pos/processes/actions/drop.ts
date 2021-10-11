import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';

export interface DropProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Resource type to drop */
  type: ResourceConstant;
}

export class DropProcess extends Process {
  type: ProcessType = 'DROP';
  data?: DropProcessData;

  run() {
    if (this.data) {
      const creep = Game.creeps[this.data.creep];

      if (creep) {
        creep.drop(this.data.type);
      }
    }

    this.complete = true;
    this.resumeParent();
  }
}
