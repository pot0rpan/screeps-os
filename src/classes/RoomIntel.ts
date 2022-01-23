import {
  packCoord,
  packCoordList,
  packId,
  packIdList,
  unpackCoordAsPos,
  unpackCoordListAsPosList,
  unpackId,
  unpackIdList,
} from 'utils/packrat';
import { cacheInTick } from 'utils/cache';

declare global {
  interface RoomMemory {
    /** [packed ID list, packed coord list] */
    sources?: [string, string] | false;

    /** [packed ID, packed coord, mineral type] or false if no mineral */
    mineral?: [string, string, MineralConstant] | false;

    /**
     * - Unowned controller: [packed ID, packed coord]
     * - Owned or reserved controller [packed ID, packed coord, type, username, level/ticks]
     * - No controller: `false`
     */
    controller?: ControllerMemoryList | false;

    /** Last time the room memory was accessed, used for cleanup and targeting */
    tick?: number;
  }
}

export type SourceProto = {
  id: Id<Source>;
  pos: RoomPosition;
};

export type MineralProto = {
  id: Id<Mineral>;
  pos: RoomPosition;
  type: MineralConstant;
};

export type ControllerProto = {
  id: Id<StructureController>;
  pos: RoomPosition;
  owner?: { username: string; level: number };
  reservation?: { username: string; ticksToEnd: number };
};

type ControllerMemoryList =
  | [string, string]
  | [string, string, 'owner' | 'reserver', string, number];

export class RoomIntel {
  protected roomName: string;

  constructor(roomName: string) {
    this.roomName = roomName;

    // Initialize memory
    if (!Memory.rooms) {
      Memory.rooms = {};
    }
    if (!Memory.rooms[roomName]) {
      Memory.rooms[roomName] = {};
    }
  }

  protected get room(): Room | undefined {
    return Game.rooms[this.roomName];
  }

  protected get memory(): RoomMemory {
    return Memory.rooms[this.roomName];
  }

  protected updateMemoryTick(): void {
    this.memory.tick = Game.time;
  }

  /** Calls all methods that save data to memory, intended for use by scouts or observer */
  public scanToMemory(): void {
    if (!this.room) return;

    this.controller;
    this.sources;
    this.mineral;
  }

  public get controller(): StructureController | ControllerProto | undefined {
    return cacheInTick(this.roomName + '_intel_controller', () => {
      // If we have visibility, add new entry or update owner/reserver
      if (this.room) {
        this.updateMemoryTick();

        if (this.memory.controller !== false) {
          const controller = this.room.controller;

          if (controller) {
            let mem: ControllerMemoryList;

            if (controller.owner) {
              mem = [
                packId(controller.id),
                packCoord(controller.pos),
                'owner',
                controller.owner.username,
                controller.level,
              ];
            } else if (controller.reservation) {
              mem = [
                packId(controller.id),
                packCoord(controller.pos),
                'reserver',
                controller.reservation.username,
                controller.reservation.ticksToEnd,
              ];
            } else {
              mem = [packId(controller.id), packCoord(controller.pos)];
            }

            this.memory.controller = mem;
          } else {
            this.memory.controller = false;
          }
        }
      }

      if (!this.memory.controller) return;

      if (this.room) {
        return this.room.controller;
      }

      // At this point we have controller info saved to memory, but no vision
      // so return the proto object
      const proto: ControllerProto = {
        id: unpackId(this.memory.controller[0]),
        pos: unpackCoordAsPos(this.memory.controller[1], this.roomName),
      };

      if (this.memory.controller.length === 5) {
        if (this.memory.controller[2] === 'owner') {
          proto.owner = {
            username: this.memory.controller[3],
            level: this.memory.controller[4],
          };
        } else {
          proto.reservation = {
            username: this.memory.controller[3],
            ticksToEnd: this.memory.controller[4],
          };
        }
      }

      return proto;
    });
  }

  /** Returns Source[] if we have vision, RoomPosition[] if no vision but we did in the past */
  public get sources(): (Source | SourceProto)[] {
    return cacheInTick(this.roomName + '_intel_sources', () => {
      const room = this.room;

      // Populate memory if not defined, or return if no vision
      if (!this.memory.sources) {
        if (!room) return [];

        this.updateMemoryTick();

        const sources = room.find(FIND_SOURCES);

        this.memory.sources = [
          packIdList(sources.map(source => source.id)),
          packCoordList(sources.map(source => source.pos)),
        ];
      }

      // Return Source objects if we have vision
      if (room) {
        return unpackIdList<Source>(this.memory.sources[0])
          .map(id => Game.getObjectById(id))
          .filter(source => !!source) as Source[];
      }

      // Return protos if we don't have vision
      const positions = unpackCoordListAsPosList(
        this.memory.sources[1],
        this.roomName
      );

      return unpackIdList<Source>(this.memory.sources[0]).map<SourceProto>(
        (id, i) => ({
          id,
          pos: positions[i],
        })
      );
    });
  }

  /** Get mineral in this room if available */
  public get mineral(): Mineral | MineralProto | undefined {
    return cacheInTick(this.roomName + '_intel_mineral', () => {
      const room = this.room;

      // Populate memory if not defined, or return if no vision
      if (this.memory.mineral === undefined) {
        if (!room) return;

        this.updateMemoryTick();

        const mineral = room.find(FIND_MINERALS)[0];

        if (mineral) {
          this.memory.mineral = [
            packId(mineral.id),
            packCoord(mineral.pos),
            mineral.mineralType,
          ];
        } else {
          this.memory.mineral = false;
        }
      }

      if (!this.memory.mineral) return;

      // Return actual object if we have vision
      if (room) {
        return Game.getObjectById(
          unpackId<Mineral>(this.memory.mineral[0])
        ) as Mineral;
      }

      // Return proto object if we don't have vision
      return {
        id: unpackId<Mineral>(this.memory.mineral[0]),
        pos: unpackCoordAsPos(this.memory.mineral[1], this.roomName),
        type: this.memory.mineral[2],
      };
    });
  }

  /** Get all exits from this room */
  public get exits(): string[] {
    return Object.values(Game.map.describeExits(this.roomName));
  }
}
