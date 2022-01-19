import { cacheForTicks } from 'utils/cache';

/**
 * Calculate number of CARRY parts needed to transport resource amount each tick between 2 points.
 * Assumes creep will be empty and able to move every tick for one direction.
 *
 * Options to adjust cost based on move ratio
 */
export function carryPartsNeeded(
  resourcePerTick: number,
  pointA: RoomPosition | _HasRoomPosition,
  pointB: RoomPosition | _HasRoomPosition,
  opts: { carryRatio: 1 | 2 } = { carryRatio: 2 }
): number {
  if (!(pointA instanceof RoomPosition)) pointA = pointA.pos;
  if (!(pointB instanceof RoomPosition)) pointB = pointB.pos;

  const pathData = getTravelPath(
    pointA,
    pointB,
    // If 1:1, plain should be same cost as roads, so adjust plain and swamp accordingly
    opts.carryRatio === 1 ? { plainCost: 1, swampCost: 5 } : undefined
  );

  const roundTripCost = pathData.path.length + pathData.cost;

  return Math.ceil((resourcePerTick * roundTripCost) / CARRY_CAPACITY);
}

/** Get path data for trip between 2 points */
function getTravelPath(
  pointA: RoomPosition,
  pointB: RoomPosition,
  opts: { plainCost: number; swampCost: number } = {
    plainCost: 2,
    swampCost: 10,
  }
): PathFinderPath {
  return cacheForTicks(pointA + '_getTravelPath_' + pointB, 300, () =>
    PathFinder.search(
      pointA,
      {
        pos: pointB,
        range: 1,
      },
      {
        plainCost: opts.plainCost,
        swampCost: opts.swampCost,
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
