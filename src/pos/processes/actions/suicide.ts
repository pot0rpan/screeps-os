import { Process } from 'pos/os/Process';
import { unpackId } from 'utils/packrat';
import { ProcessData, ProcessType } from '..';

export interface SuicideProcessData extends ProcessData {
  /** Creep name */
  creep: string;
}

export class SuicideProcess extends Process<SuicideProcessData> {
  type: ProcessType = 'SUICIDE';

  run() {
    const creep = Game.creeps[this.data.creep];

    if (creep) {
      creep.say('peace');
      creep.suicide();
    }

    this.complete = true;
    this.resumeParent();
  }
}
