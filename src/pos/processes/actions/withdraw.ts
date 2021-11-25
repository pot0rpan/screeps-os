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

  /** Optional amount to withdraw */
  amount?: number;
}

export class WithdrawProcess extends Process<WithdrawProcessData> {
  type: ProcessType = 'WITHDRAW';

  run() {
    const creep = Game.creeps[this.data.creep];
    const target = Game.getObjectById(
      unpackId<AnyStoreStructure>(this.data.target)
    );

    if (creep && target) {
      creep.withdraw(target, this.data.type, this.data.amount);
    }

    this.complete = true;
  }
}
