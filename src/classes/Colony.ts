import { cacheInHeap, cacheInTick } from 'utils/cache';
import { isSim } from 'utils/room';
import { CreepType } from './CreepBuilder';
import { Empire } from './Empire';
import {
  BuildingPlansPacked,
  BuildingPlansRcl,
  RoomPlanner,
} from './RoomPlanner';

export interface ColonyMemory {
  spawnQueue: SpawnQueueItem[];

  // TODO: Only RCL 1 is currently saved
  /** Game.time when each rcl is first achieved */
  rcls: number[];

  /** Packed building plans */
  plans: BuildingPlansPacked;

  /** structureType_packedPos: Min RCL override */
  plansRcl: BuildingPlansRcl;

  /** Packed bunker center coord */
  bunkerCenter?: string;
}

export interface SpawnQueueItem {
  key: string;
  type: CreepType;
  priority: number;
  name: string;

  /** Process to suspend for 1 tick upon spawning since creep won't be available until next tick */
  suspendProc?: string;
}

export const SPAWN_STATE_WAIT = 'WAIT';
export const SPAWN_STATE_SPAWNING = 'SPAWNING';
export const SPAWN_STATE_NOT_FOUND = false;

export type SpawnState =
  | typeof SPAWN_STATE_WAIT
  | typeof SPAWN_STATE_SPAWNING
  | typeof SPAWN_STATE_NOT_FOUND;

export class Colony {
  roomName: string;
  empire: Empire;
  roomPlanner: RoomPlanner;

  constructor(roomName: string, empire: Empire) {
    this.roomName = roomName;
    this.empire = empire;
    this.roomPlanner = new RoomPlanner(this);
  }

  public get sources(): Source[] {
    return cacheInTick(this.roomName + '_sources', () => {
      const sourceIds = cacheInHeap(this.roomName + '_sources', () => {
        let sources = this.room.find(FIND_SOURCES);

        // Ignore annoying sources
        if (isSim()) {
          sources = sources.filter(
            src => !src.pos.isEqualTo(6, 44) && !src.pos.isEqualTo(35, 2)
          );
        }

        return sources.map(source => source.id);
      });

      return sourceIds.map(id => Game.getObjectById(id) as Source);
    });
  }

  public get spawns(): StructureSpawn[] {
    return this.room.find(FIND_MY_SPAWNS);
  }

  public get extensions(): StructureExtension[] {
    return this.room.find(FIND_MY_STRUCTURES, {
      filter: struct => struct.structureType === STRUCTURE_EXTENSION,
    });
  }

  public get storage(): StructureStorage | undefined {
    return this.room.storage;
  }

  public get controllerContainer(): StructureContainer | undefined {
    return this.room
      .controller!.pos.findInRange<StructureContainer>(FIND_STRUCTURES, 2)
      .find(struct => struct.structureType === STRUCTURE_CONTAINER);
  }

  public get controllerLink(): StructureLink | undefined {
    return this.room
      .controller!.pos.findInRange<StructureLink>(FIND_STRUCTURES, 2)
      .find(struct => struct.structureType === STRUCTURE_LINK);
  }

  public get constructionSites(): ConstructionSite[] {
    return this.room.findConstructionSites();
  }

  public get rcl(): number {
    return this.room.controller?.level ?? 0;
  }

  public get room(): Room {
    return Game.rooms[this.roomName];
  }

  public get mineral(): Mineral | undefined {
    return this.room.find(FIND_MINERALS)[0];
  }

  public addToSpawnQueue(
    key: string,
    type: CreepType,
    name: string,
    priority: number,
    suspendProc?: string
  ): void {
    if (!this.checkSpawnQueue(key)) {
      Memory.POS.colonies[this.roomName].spawnQueue.push({
        key,
        type,
        name,
        priority,
        suspendProc,
      });
    }
  }

  public checkSpawnQueue(key: string): SpawnState {
    const foundInQueue = Memory.POS.colonies[this.roomName].spawnQueue.find(
      item => item.key === key
    );

    if (foundInQueue) {
      return SPAWN_STATE_WAIT;
    }

    const spawning = this.spawns.find(
      spawn => spawn.spawning && spawn.memory.key === key
    );

    if (spawning) {
      return SPAWN_STATE_SPAWNING;
    }

    return SPAWN_STATE_NOT_FOUND;
  }

  public removeFromSpawnQueue(key: string): void {
    Memory.POS.colonies[this.roomName].spawnQueue = Memory.POS.colonies[
      this.roomName
    ].spawnQueue.filter(item => item.key !== key);
  }

  public getNextInSpawnQueue(): SpawnQueueItem | undefined {
    if (!Memory.POS.colonies[this.roomName].spawnQueue.length) return;
    return _.max(Memory.POS.colonies[this.roomName].spawnQueue, 'priority');
  }
}
