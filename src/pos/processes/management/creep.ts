import { config } from 'config';
import { Process } from 'pos/os/Process';
import { packId } from 'utils/packrat';
import { ProcessType } from '..';
import { RecycleProcessData } from '../actions/recycle';
import { SuicideProcessData } from '../actions/suicide';

/** Deletes dead creep memory and kills creeps with no lifetime process assigned */
export class CreepManagementProcess extends Process {
  type: ProcessType = 'CREEP_MGMT';

  run() {
    for (const name in Memory.creeps) {
      if (!(name in Game.creeps)) {
        // Delete dead creep memory
        delete Memory.creeps[name];
        continue;
      }

      // Recycle or suicide creep if it didn't get a process assigned
      // Generally we can recycle as the creep will still be adjacent to spawn
      if (
        !Game.creeps[name].spawning &&
        !this.kernel.hasProcess('lifetime-' + name) &&
        !Game.creeps[name].memory.squad
      ) {
        const creep = Game.creeps[name];
        const spawn = creep.pos.findInRange(FIND_MY_SPAWNS, 1)[0];

        if (spawn) {
          this.kernel.spawnProcess<RecycleProcessData>(
            'RECYCLE',
            this.name + '-RECYCLE',
            this.priority - 2,
            { creep: name, spawn: packId(spawn.id) }
          );
        } else {
          this.kernel.spawnProcess<SuicideProcessData>(
            'SUICIDE',
            this.name + '-SUICIDE',
            this.priority - 2,
            { creep: name }
          );
        }
        continue;
      }

      // Clean up stale, unnecessary values in memory
      if (Game.time - (Memory.creeps[name]._movedFor?.[1] || 0) > 20) {
        delete Memory.creeps[name]._movedFor;
      }
    }

    this.suspend = config.ticks.CREEP_MGMT || false;
  }
}
