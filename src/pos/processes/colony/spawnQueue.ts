import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface SpawnMemory {
    key?: string;
  }

  interface CreepMemory {
    homeRoom: string;
  }
}

export class SpawnQueueProcess extends ColonySubProcess {
  type: ProcessType = 'SPAWN_QUEUE';

  run() {
    // Make sure colony still exists
    if (!this.colony) {
      this.complete = true;
      return;
    }

    this.logger.debug(
      this.colony.roomName,
      'Spawn Queue:',
      JSON.stringify(
        Memory.POS.colonies[this.colony.roomName].spawnQueue,
        null,
        2
      )
    );

    const nextToSpawn = this.colony.getNextInSpawnQueue();

    if (nextToSpawn) {
      this.logger.debug('nextToSpawn:', JSON.stringify(nextToSpawn, null, 2));

      const spawn = this.colony.spawns.find(spawn => !spawn.spawning);

      if (spawn) {
        const { body } = this.kernel.data.creepBuilder.build(
          nextToSpawn.type,
          spawn.room.energyCapacityAvailable,
          nextToSpawn.limit
        );

        if (body.length) {
          if (
            spawn.spawnCreep(body, nextToSpawn.name, {
              memory: { homeRoom: this.colony.roomName },
            }) === OK
          ) {
            this.logger.info('spawning', nextToSpawn.type, nextToSpawn.name);

            spawn.memory.key = nextToSpawn.key;
            this.colony.removeFromSpawnQueue(nextToSpawn.key);

            if (nextToSpawn.suspendProc) {
              this.logger.debug(
                this,
                'suspending process',
                nextToSpawn.suspendProc
              );
              const suspendProc = this.kernel.getProcess(
                nextToSpawn.suspendProc
              );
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
