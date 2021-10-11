import { CreepBuilder } from 'classes/CreepBuilder';
import { ProcessType } from '.';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface SpawnMemory {
    key?: string;
  }
}

export interface SpawnQueueProcessData extends ColonySubProcessData {}

export class SpawnQueueProcess extends ColonySubProcess {
  type: ProcessType = 'SPAWN_QUEUE';

  run() {
    const colony = this.getColonyProcess()?.colony;

    // Make sure colony still exists
    if (!colony) {
      this.complete = true;
      return;
    }

    const nextToSpawn = colony.getNextInSpawnQueue();

    if (nextToSpawn) {
      const spawn = colony.spawns.find(spawn => !spawn.spawning);

      if (spawn) {
        const { body } = CreepBuilder.build(
          nextToSpawn.type,
          spawn.room.energyCapacityAvailable
        );

        if (spawn.spawnCreep(body, nextToSpawn.name) === OK) {
          this.logger.info('spawning', nextToSpawn.type, nextToSpawn.name);

          spawn.memory.key = nextToSpawn.key;
          colony.removeFromSpawnQueue(nextToSpawn.key);

          if (nextToSpawn.suspendProc) {
            this.logger.debug(
              this,
              'suspending process',
              nextToSpawn.suspendProc
            );
            const suspendProc = this.kernel.getProcess(nextToSpawn.suspendProc);
            if (suspendProc) suspendProc.suspend = 1;
          }
        }
      } else {
        this.logger.debug(
          this,
          'waiting for energy to spawn',
          nextToSpawn.type
        );
      }
    }
  }
}
