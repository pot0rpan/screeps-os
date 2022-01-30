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

const directions: DirectionConstant[] = [
  TOP,
  TOP_RIGHT,
  RIGHT,
  BOTTOM_RIGHT,
  BOTTOM,
  BOTTOM_LEFT,
  LEFT,
  TOP_LEFT,
];

const UNBLOCK_SPAWN_TICKS = 3;

export class SpawnQueueProcess extends ColonySubProcess {
  type: ProcessType = 'SPAWN_QUEUE';

  private blockedSpawns: { [name: string]: number } = {};

  run() {
    // Make sure colony still exists
    if (!this.colony) {
      this.complete = true;
      return;
    }

    this.helpBlockedSpawns();

    this.logger.debug(
      this.colony.roomName,
      'Spawn Queue:',
      JSON.stringify(
        Memory.POS.colonies[this.colony.roomName].spawnQueue,
        null,
        2
      )
    );

    if (this.colony.rcl > 1 && this.room()!.energyAvailable < 300) {
      return;
    }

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

      this.logger.debug('nextToSpawn:', JSON.stringify(nextToSpawn, null, 2));

      const { body, cost } = CreepBuilder.build(
        nextToSpawn.type,
        isEmergency
          ? spawn.room.energyAvailable
          : spawn.room.energyCapacityAvailable,
        nextToSpawn.limit,
        nextToSpawn.tier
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
        energyStructures: (
          this.colony.spawns as (StructureSpawn | StructureExtension)[]
        ).concat(this.colony.extensions),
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

        // Submit boost requests
        for (const [compound, amount] of nextToSpawn.boostCompounds || []) {
          this.colony.alchemy.addBoostRequest(
            nextToSpawn.name,
            compound,
            amount
          );
        }

        break;
      }
    }
  }

  private getSpawnDirections(
    spawn: StructureSpawn
  ): DirectionConstant[] | undefined {
    // Doesn't matter if no Operator yet
    if (spawn.room.controller!.level < 5) return directions;

    const bunkerCenter =
      this.colony!.roomPlanner.bunkerCenter ||
      new RoomPosition(25, 25, this.colony!.roomName);
    const centerDir = spawn.pos.getDirectionTo(bunkerCenter);

    return directions.filter(dir => dir !== centerDir);
  }

  /**
   *  Forcibly move a blocking creep if possible,
   *  only move 1 creep per tick for cheap way to avoid collisions
   */
  private helpBlockedSpawns(): void {
    // Clean up old entries
    for (const name in this.blockedSpawns) {
      if (Game.spawns[name].spawning?.remainingTime !== 0) {
        delete this.blockedSpawns[name];
      }
    }

    for (const spawn of this.colony!.spawns) {
      if (spawn.spawning?.remainingTime !== 0) {
        continue;
      }

      if (!this.blockedSpawns[spawn.name]) {
        this.blockedSpawns[spawn.name] = Game.time;
      }

      if (
        Game.time - this.blockedSpawns[spawn.name] + 1 <
        UNBLOCK_SPAWN_TICKS
      ) {
        continue;
      }

      for (const creep of spawn.pos.findInRange(FIND_MY_CREEPS, 1)) {
        // Make sure the creep is not already moving and is able to move for us
        if (
          (creep.memory._trav?.path?.length || 0) > 1 ||
          creep.fatigue ||
          !creep.getActiveBodyparts(MOVE)
        ) {
          continue;
        }

        const openPos = creep.pos.getAdjacentPositions(1, false, false)[0];

        if (openPos) {
          delete this.blockedSpawns[spawn.name];
          creep.move(creep.pos.getDirectionTo(openPos));
          creep.say('my bad!');
          return;
        }
      }
    }
  }
}
