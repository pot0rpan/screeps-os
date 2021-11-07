import { Process } from 'pos/os/Process';
import { unpackId } from 'utils/packrat';
import { ProcessData, ProcessType } from '..';

export interface RecycleProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed spawn ID */
  spawn: string;
}

export class RecycleProcess extends Process<RecycleProcessData> {
  type: ProcessType = 'RECYCLE';

  run() {
    const creep = Game.creeps[this.data.creep];
    const spawn = Game.getObjectById(unpackId<StructureSpawn>(this.data.spawn));

    if (creep && spawn) {
      spawn.recycleCreep(creep);
    }

    this.complete = true;
    this.resumeParent();
  }
}
