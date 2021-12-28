import { CreepBuilder } from 'classes/CreepBuilder';
import { ProcessType } from '..';
import { ColonySubProcess } from './colony';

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

    // Emergency spawn if:
    // - No fillers and no transporters
    // OR
    // - We have storage but it doesn't have enough energy to fill extensions
    //   This fixes when only Filler is left but no energy, so we must spawn small harvesters/transporters
    const isEmergency =
      (!this.colony.census.get().FILLER?.length &&
        !this.colony.census.get().TRANSPORTER?.length) ||
      (this.colony.storage instanceof StructureStorage &&
        this.colony.storage.store.getUsedCapacity(RESOURCE_ENERGY) <
          this.colony.room.energyCapacityAvailable);

    while (true) {
      const nextToSpawn = this.colony.getNextInSpawnQueue(ignoreKeys);

      if (!nextToSpawn) break;
      ignoreKeys.push(nextToSpawn.key);

      // TODO: Make this configurable
      if (
        nextToSpawn.type === 'operator' &&
        !this.colony?.roomPlanner.bunkerCenter?.isNearTo(spawn.pos)
      ) {
        continue;
      }

      this.logger.debug('nextToSpawn:', JSON.stringify(nextToSpawn, null, 2));

      const { body, cost } = CreepBuilder.build(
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

      const res = spawn.spawnCreep(body, nextToSpawn.name, {
        memory: { homeRoom: this.colony.roomName },
        directions: this.getSpawnDirections(spawn),
      });

      if (res === ERR_NAME_EXISTS) {
        // If name is taken, remove from queue so it can be re-added with a new name
        this.colony.removeFromSpawnQueue(nextToSpawn.key);
      } else if (res === OK) {
        this.logger.debug('spawning', nextToSpawn.type, nextToSpawn.name);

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

  private getSpawnDirections(
    spawn: StructureSpawn
  ): DirectionConstant[] | undefined {
    // Doesn't matter if no Operator yet
    if (spawn.room.controller!.level < 5) return;

    // Default directions for outer 2 spawns
    let directions: DirectionConstant[] = [RIGHT, BOTTOM, BOTTOM_LEFT];

    // Only spawn in directions that work with bunker layout
    // if spawn is center spawn, only spawn to center if Operator
    const bunkerCenter =
      this.colony!.roomPlanner.bunkerCenter ||
      new RoomPosition(25, 25, this.colony!.roomName);

    // If center spawn AVOID spawning to bunkerCenter
    // Operator will override when it starts spawning
    if (spawn.pos.getRangeTo(bunkerCenter) === 1) {
      directions = [TOP, RIGHT, TOP_LEFT, BOTTOM_RIGHT];
    }

    return directions;
  }
}
