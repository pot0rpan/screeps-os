import { cacheForTicks } from 'utils/cache';
import { normalizePos } from 'utils/roomPosition';

/** Calculate the resource/tick the creeps can transport between 2 points */
function transportRate(
  creeps: (Creep | string)[],
  pointA: RoomPosition | _HasRoomPosition,
  pointB: RoomPosition | _HasRoomPosition
): number {
  const totalCarry =
    _.sum(
      creeps,
      creep =>
        (creep instanceof Creep
          ? creep
          : Game.creeps[creep]
        )?.getActiveBodyparts(CARRY) ?? 0
    ) * CARRY_CAPACITY;

  pointA = normalizePos(pointA);
  pointB = normalizePos(pointB);

  const distance = getTravelTicks(pointA, pointB);

  return totalCarry / (distance * 2);
}

/**
 * Calculate number of CARRY parts needed to transport resource amount each tick between 2 points.
 * Assumes creep will be empty and able to move every tick for one direction.
 */
export function carryPartsNeeded(
  resourcePerTick: number,
  pointA: RoomPosition | _HasRoomPosition,
  pointB: RoomPosition | _HasRoomPosition
): number {
  if (!(pointA instanceof RoomPosition)) pointA = pointA.pos;
  if (!(pointB instanceof RoomPosition)) pointB = pointB.pos;

  const roundTripCost = getTravelTicks(pointA, pointB, true);

  return Math.ceil((resourcePerTick * roundTripCost) / CARRY_CAPACITY);
}

/**
 * Number of ticks it will take for a 2-way trip between 2 points.
 * Optionally account for creep being empty half the trip for 1 move/tick.
 */
function getTravelTicks(
  pointA: RoomPosition,
  pointB: RoomPosition,
  emptyOneWay = false
): number {
  const pathData = getTravelPath(pointA, pointB);

  if (emptyOneWay) {
    return pathData.cost + pathData.path.length;
  } else {
    return pathData.cost * 2;
  }
}

/** Get path data for trip between 2 points */
function getTravelPath(
  pointA: RoomPosition,
  pointB: RoomPosition
): PathFinderPath {
  return cacheForTicks(pointA + '_getTravelPath_' + pointB, 300, () =>
    PathFinder.search(
      pointA,
      {
        pos: pointB,
        range: 1,
      },
      {
        plainCost: 2,
        swampCost: 10,
        roomCallback: roomName => {
          const cm = new PathFinder.CostMatrix();
          const room = Game.rooms[roomName];
          if (!room) return cm;

          for (const struct of room.find(FIND_STRUCTURES)) {
            if (struct.structureType === STRUCTURE_ROAD) {
              cm.set(struct.pos.x, struct.pos.y, 1);
            } else if (
              struct.structureType !== STRUCTURE_CONTAINER &&
              (struct.structureType !== STRUCTURE_RAMPART || !struct.my)
            ) {
              cm.set(struct.pos.x, struct.pos.y, 0xff);
            }
          }

          return cm;
        },
      }
    )
  );
}
