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

    if (this.room()!.energyAvailable < 300) return;

    let ignoreKeys: string[] = [];

    const spawn = this.colony.spawns.find(spawn => !spawn.spawning);
    if (!spawn) return;

    const isEmergency =
      !this.colony.census.get().FILLER?.length &&
      !this.colony.census.get().TRANSPORTER?.length;

    while (true) {
      const nextToSpawn = this.colony.getNextInSpawnQueue(ignoreKeys);

      if (!nextToSpawn) break;
      ignoreKeys.push(nextToSpawn.key);

      this.logger.debug('nextToSpawn:', JSON.stringify(nextToSpawn, null, 2));

      const { body, cost } = this.kernel.data.creepBuilder.build(
        nextToSpawn.type,
        isEmergency
          ? spawn.room.energyAvailable
          : spawn.room.energyCapacityAvailable,
        nextToSpawn.limit
      );

      if (!body.length) {
        this.logger.debug(
          this,
          'waiting for more extensions to spawn',
          nextToSpawn.type
        );
        continue;
      }

      if (cost > spawn.room.energyAvailable) {
        this.logger.debug(
          this,
          'waiting for energy to spawn',
          nextToSpawn.type
        );
        break;
      }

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
          const suspendProc = this.kernel.getProcess(nextToSpawn.suspendProc);
          if (suspendProc) suspendProc.suspend = 1;
        }
        break;
      }
    }
  }
}
