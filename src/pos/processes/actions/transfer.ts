import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface TransferProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed target ID */
  target: string;

  /** Resource type to transfer */
  type: ResourceConstant;
}

export class TransferProcess extends Process {
  type: ProcessType = 'TRANSFER';
  data?: TransferProcessData;

  run() {
    if (this.data) {
      const creep = Game.creeps[this.data.creep];
      const target = Game.getObjectById(
        unpackId<AnyStoreStructure>(this.data.target)
      );

      if (creep && target) {
        creep.transfer(target, this.data.type);
      }
    }

    this.complete = true;
  }
}
