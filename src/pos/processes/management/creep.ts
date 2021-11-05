import { config } from 'config';
import { Process } from 'pos/os/Process';
import { ProcessType } from '..';

export class CreepManagementProcess extends Process {
  type: ProcessType = 'CREEP_MGMT';

  run() {
    for (const name in Memory.creeps) {
      if (!(name in Game.creeps)) {
        delete Memory.creeps[name];
      }
    }

    this.suspend = config.ticks.CREEP_MGMT;
  }
}
