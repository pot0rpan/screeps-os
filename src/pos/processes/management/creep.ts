import { config } from 'config';
import { Process } from 'pos/os/Process';
import { ProcessType } from '..';

export class CreepManagementProcess extends Process {
  type: ProcessType = 'CREEP_MGMT';

  run() {
    for (const name in Memory.creeps) {
      if (!(name in Game.creeps)) {
        delete Memory.creeps[name];
      } else if (
        !Game.creeps[name].spawning &&
        !Object.keys(Memory.creeps[name]).length
      ) {
        Game.creeps[name].say('no proc');
        // TODO: Sometimes creeps get no lifetime process assigned (bug)
        // TODO: if can't fix, reassign or kill them
        // Game.creeps[name].suicide();
        // delete Memory.creeps[name];
      }
    }

    this.suspend = config.ticks.CREEP_MGMT;
  }
}
