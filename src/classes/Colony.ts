import { CreepType } from './CreepBuilder';
import { Empire } from './Empire';

export interface ColonyMemory {
  spawnQueue: SpawnQueueItem[];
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
  public roomName: string;
  private empire: Empire;
  private _sources?: Id<Source>[];

  constructor(roomName: string, empire: Empire) {
    this.roomName = roomName;
    this.empire = empire;
  }

  public get sources(): Source[] {
    if (!this._sources) {
      this._sources = Game.rooms[this.roomName]
        .find(FIND_SOURCES)
        .map(source => source.id);
    }
    return this._sources.map(id => Game.getObjectById(id) as Source);
  }

  public get spawns(): StructureSpawn[] {
    return Game.rooms[this.roomName].find(FIND_MY_SPAWNS);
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
