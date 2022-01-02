import { Colony } from 'classes/Colony';
import { cacheInTick } from 'utils/cache';

declare global {
  interface RoomPosition {
    getAdjacentPositions(
      length?: number,
      ignoreCreeps?: boolean,
      ignoreStructures?: boolean
    ): RoomPosition[];
    getLinearRangeTo(pos: RoomPosition | _HasRoomPosition): number;
    findClosestWalkableRampart(
      colony: Colony,
      ignoreCreeps?: string[]
    ): StructureRampart | undefined;
    isNearEdge(distance?: number): boolean;
    isWalkable(ignoreCreeps?: string[] | boolean): boolean;
  }
}

export default (() => {
  RoomPosition.prototype.getAdjacentPositions = function (
    length = 1,
    ignoreCreeps = true,
    ignoreStructures = true
  ) {
    return cacheInTick(
      `${this}_getAdjacentPositions_${length}_${ignoreCreeps}`,
      () => {
        const adjacentPositions: RoomPosition[] = [];

        const startX = Math.max(this.x - length, 1);
        const startY = Math.max(this.y - length, 1);

        for (let x = startX; x <= this.x + length && x < 49; x++) {
          for (let y = startY; y <= this.y + length && y < 49; y++) {
            if (x === this.x && y === this.y) continue;

            if (
              new Room.Terrain(this.roomName).get(x, y) !== TERRAIN_MASK_WALL
            ) {
              const pos = new RoomPosition(x, y, this.roomName);

              if (!ignoreCreeps && pos.lookFor(LOOK_CREEPS).length) {
                continue;
              }

              if (!ignoreStructures) {
                const structInTheWay = pos
                  .lookFor(LOOK_STRUCTURES)
                  .find(struct => {
                    if (
                      struct.structureType === STRUCTURE_RAMPART &&
                      (struct as StructureRampart).my
                    ) {
                      return false;
                    }
                    if (
                      struct.structureType === STRUCTURE_ROAD ||
                      struct.structureType === STRUCTURE_CONTAINER
                    ) {
                      return false;
                    }
                    return true;
                  });

                if (structInTheWay) continue;
              }

              adjacentPositions.push(pos);
            }
          }
        }

        return adjacentPositions;
      }
    );
  };

  RoomPosition.prototype.getLinearRangeTo = function (
    pos: RoomPosition | _HasRoomPosition
  ) {
    if (!(pos instanceof RoomPosition)) {
      pos = pos.pos;
    }

    return Math.sqrt(Math.pow(pos.x - this.x, 2) + Math.pow(pos.y - this.y, 2));
  };

  RoomPosition.prototype.findClosestWalkableRampart = function (
    colony: Colony,
    ignoreCreeps = []
  ) {
    for (const rampart of colony.ramparts) {
      if (rampart.isWalkable(ignoreCreeps)) return rampart;
    }

    return;
  };

  RoomPosition.prototype.isNearEdge = function isNearEdge(distance = 3) {
    return (
      this.x < distance ||
      this.x > 49 - distance ||
      this.y < distance ||
      this.y > 49 - distance
    );
  };

  RoomPosition.prototype.isWalkable = function (ignoreCreeps = true) {
    // Wall?
    if (
      new Room.Terrain(this.roomName).get(this.x, this.y) ===
        TERRAIN_MASK_WALL &&
      !this.lookFor(LOOK_STRUCTURES).find(
        struct => struct.structureType === STRUCTURE_ROAD
      )
    ) {
      return false;
    }

    // Blocking creeps?
    if (
      this.lookFor(LOOK_CREEPS).find(creep => {
        // If ignore is false, we found a blocking creep
        if (ignoreCreeps === false) return true;

        // If ignore is true, ignore all
        if (ignoreCreeps === true) {
          return false;
        }

        // Ignore is a list of creep names, check it
        return !ignoreCreeps.includes(creep.name);
      })
    ) {
      return false;
    }

    // Blocking structures?
    if (
      this.lookFor(LOOK_STRUCTURES).find(struct => {
        if (struct instanceof StructureRampart) {
          if (struct.my || struct.isPublic) {
            return false;
          }
        } else if (
          struct instanceof StructureRoad ||
          struct instanceof StructureContainer
        ) {
          return false;
        }

        return true;
      })
    ) {
      return false;
    }

    // Blocking construction sites?
    if (
      this.lookFor(LOOK_CONSTRUCTION_SITES).find(
        site =>
          // Not ours? We can stomp it
          !site.my ||
          // Is ours? Make sure it's not walkable
          (site.structureType !== STRUCTURE_CONTAINER &&
            site.structureType !== STRUCTURE_ROAD &&
            site.structureType !== STRUCTURE_RAMPART)
      )
    ) {
      return false;
    }

    return true;
  };
})();
