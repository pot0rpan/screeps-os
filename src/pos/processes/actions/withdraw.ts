import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface WithdrawProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed target ID */
  target: string;

  /** Resource type to withdraw */
  type: ResourceConstant;
}

export class WithdrawProcess extends Process {
  type: ProcessType = 'WITHDRAW';
  data?: WithdrawProcessData;

  run() {
    if (this.data) {
      const creep = Game.creeps[this.data.creep];
      const target = Game.getObjectById(
        unpackId<AnyStoreStructure>(this.data.target)
      );

      if (creep && target) {
        creep.withdraw(target, this.data.type);
      }
    }

    this.complete = true;
  }
}
