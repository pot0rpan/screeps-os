import { clamp } from 'utils';
import { cacheInHeap } from './cache';
import { packPos } from './packrat';
import { TravelToOptions } from './Traveler';

declare global {
  interface CreepMemory {
    /** [Tick, Direction] */
    _moveDir?: [number, DirectionConstant];
  }
}

export type AnchorDirection = TOP_LEFT | BOTTOM_RIGHT;

export const squadFormationOffsets: Record<
  AnchorDirection,
  { x: number; y: number }[]
> = {
  [TOP_LEFT]: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  [BOTTOM_RIGHT]: [
    { x: 0, y: 0 },
    { x: 0, y: -1 },
    { x: -1, y: 0 },
    { x: -1, y: -1 },
  ],
};

const squadCmOffsets: Record<AnchorDirection, { dx: number; dy: number }> = {
  [TOP_LEFT]: { dx: -1, dy: -1 },
  [BOTTOM_RIGHT]: { dx: 1, dy: 1 },
};

/** Is each creep adjacent to the one before and after it in the array? */
export function inSnakeFormation(creeps: Creep[]): boolean {
  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];

    if (creep.pos.isNearEdge(2)) continue;

    const previous = creeps[Math.max(i - 1, 0)];
    const next = creeps[Math.min(i + 1, creeps.length - 1)];

    if (!creep.pos.isNearTo(previous) || !creep.pos.isNearTo(next)) {
      return false;
    }
  }

  return true;
}

// Are all creeps in squad formation?
export function inSquadFormation(
  creeps: Creep[],
  anchor: AnchorDirection
): boolean {
  const anchorPos = creeps[0].pos;

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];

    if (creep.pos.isNearEdge(1)) continue;

    if (
      creep.pos.x !== anchorPos.x + squadFormationOffsets[anchor][i].x ||
      creep.pos.y !== anchorPos.y + squadFormationOffsets[anchor][i].y
    ) {
      return false;
    }
  }

  return true;
}

export function formSnake(creeps: Creep[]): void {
  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    const previous = creeps[i - 1] as Creep | undefined;

    if (!previous) continue; // First creep (i == 0), stay put

    creep.travelTo(previous, { range: 1 });
  }
}

export function formSquad(creeps: Creep[], anchor: AnchorDirection): void {
  const anchorCreep = creeps[0];

  for (
    let i = 0;
    i < creeps.length && i < squadFormationOffsets[anchor].length;
    i++
  ) {
    const creep = creeps[i];

    const targetPos = new RoomPosition(
      clamp(anchorCreep.pos.x + squadFormationOffsets[anchor][i].x, 0, 49),
      clamp(anchorCreep.pos.y + squadFormationOffsets[anchor][i].y, 0, 49),
      anchorCreep.pos.roomName
    );

    if (!targetPos.isWalkable(creeps.map(creep => creep.name))) {
      const newAnchorPos = _.sample(
        anchorCreep.pos.getAdjacentPositions(1, false, false)
      );

      if (newAnchorPos) {
        anchorCreep.move(anchorCreep.pos.getDirectionTo(newAnchorPos));
      }

      anchorCreep.say('stuck');

      return;
    }

    if (!creep.pos.isEqualTo(targetPos)) {
      if (creep.pos.isNearTo(targetPos)) {
        creep.move(creep.pos.getDirectionTo(targetPos));
      } else {
        creep.travelTo(targetPos);
      }
    }
  }
}

export function snakeMove(
  creeps: Creep[],
  pos: RoomPosition,
  opts: TravelToOptions = {}
): void {
  if (!inSnakeFormation(creeps)) {
    return formSnake(creeps);
  }

  if (creeps.find(creep => creep.fatigue)) return;

  // Move to target as snake, no squad pathing yet
  for (let i = 0; i < creeps.length; i++) {
    const previous = creeps[i - 1] as Creep | undefined;
    const creep = creeps[i];

    // Path with first creep
    if (!previous) {
      creep.travelTo(pos, opts);
    } else {
      creep.move(creep.pos.getDirectionTo(previous));
    }
  }
}

// https://screeps.admon.dev/building-planner/?share=N4IgdghgtgpiBcIQBoQHcD2AnANgEwRCigxRAGcALCLAxKmvABjKwGMcEAOVAIwFcAlvkFgA5uQSg2GMOQAuWfm3kw8AdQg5O8UAAcMk+AG1QADwQBGAMyoAnggBMTAL7JzVgCz2njtx-gbH3hHP3cQC0DHYMdrfwiraJAHELCAy0sYtITAzOSnS3jIjJjXcOKklOciq1t8kMLyxJjG9O966qbAgHZSmsCAVj6uywA2YfTx+ssATn7LXum5kZ4l+Zng2f7Yza5tupSF7fbD7v3N0e3KqzOu0N3tvMO9u6YHlff0jemXgOdN25-J43R4XK5gu7XQbnaYDGGHTzHTaIu4nKxw1EQv5DaaXTEdOJ3HFVFF-KZVDFkmJ4qkdQE5RzEpy-BkHJyk1kxQl-NENJEdbKRRy84X8qo0hlMkKUyXU7ZSxz0oUipVONkhVUhEUyoXqxnwpwSoVQxxG3wxTX3Dos3UxG3su0GkLLNotFwAXTcIAMaBgWAAynoIGgwFJvYYEMZPagsNAg1h5GGDEZTDlLCbBVY3gT5sCQty03nRSNsyT5nqC8U9RziiLK14YojoyAYGZVHJBLIkxGTAFeWN+lKB11+5qh5rLCKa+jG-MFfXAqX2bnZyMi3Fm1gMBA6Poe6nIuSrPb4ItDi6cqsqmUAt8qoVm+QgyHuyn0kv8-M6x6XL+gA
/** Move as squad, returns `true` if pathing succeeds, anchor should be switched if `false` is returned */
export function squadMove(
  creeps: Creep[],
  pos: RoomPosition,
  anchor: AnchorDirection,
  opts: TravelToOptions = {}
): boolean {
  if (!inSquadFormation(creeps, anchor)) {
    formSquad(creeps, anchor);
    return true;
  }

  opts.range ??= 0;

  // If all are in position, do nothing
  if (
    creeps.filter(creep => creep.pos.inRangeTo(pos, opts.range! + 1)).length ===
    creeps.length
  ) {
    creeps[0].say('👍');
    return true;
  }

  if (creeps.find(creep => creep.fatigue)) return true;

  const roomCallback = (roomName: string): CostMatrix => {
    return getSquadCostMatrix(roomName, creeps, anchor);
  };

  // Find a path
  const ret = PathFinder.search(
    creeps[0].pos,
    { pos, range: opts.range },
    {
      maxRooms: opts.maxRooms,
      plainCost: opts.offRoad ? 1 : opts.ignoreRoads ? 1 : 2,
      swampCost: opts.offRoad ? 1 : opts.ignoreRoads ? 5 : 10,
      roomCallback,
    }
  );

  if (ret.incomplete) {
    console.log('[squadMove]: Incomplete path!');
    return false;
  }

  if (ret.path.length) {
    console.log('moving');

    const nextPos = ret.path[0];
    const direction = creeps[0].pos.getDirectionTo(nextPos);

    for (let i = 0; i < creeps.length; i++) {
      const creep = creeps[i];
      creep.move(direction);
      creep.memory._moveDir = [Game.time, direction];
      // creep.memory._targetPos = [
      //   Game.time,
      //   packPos(squadFormationOffsets[anchor]),
      // ];
    }
  }

  return true;
}

export function getSquadCostMatrix(
  roomName: string,
  creeps: Creep[],
  anchor: AnchorDirection
): CostMatrix {
  const cpu = Game.cpu.getUsed();

  const cm = getCombatCostMatrix(
    roomName,
    creeps.map(creep => creep.name),
    anchor
  ).clone();

  console.log(
    '[getSquadCostMatrix] CPU:',
    (Game.cpu.getUsed() - cpu).toFixed(3)
  );

  visualizeCostMatrix(roomName, cm, anchor === BOTTOM_RIGHT ? 'blue' : 'red');

  return cm;
}

/**
 * Get a cost matrix populated with wall data, with optional squad offsets.
 * Cached forever on heap since terrain won't change
 */
function getTerrainCostMatrix(
  roomName: string,
  anchor?: AnchorDirection
): CostMatrix {
  return cacheInHeap('getTerrainCostMatrix_' + roomName + anchor, () => {
    const cm = new PathFinder.CostMatrix();
    const terrain = new Room.Terrain(roomName);

    // Add offsets
    for (let x = 0; x < 50; x++) {
      for (let y = 0; y < 50; y++) {
        if (terrain.get(x, y) === TERRAIN_MASK_WALL) {
          // Mark actual wall
          cm.set(x, y, 0xff);

          // Mark offset positions if anchor was provided
          if (anchor) {
            markOffsets(x, y, anchor, cm);
          }
        }
      }
    }

    return cm;
  }).clone();
}

/** Marks offsets for the provided anchor direction, **modifies CM in place** */
function markOffsets(
  x: number,
  y: number,
  anchor: AnchorDirection,
  cm: CostMatrix,
  cost = 0xff
): CostMatrix {
  const { dx, dy } = squadCmOffsets[anchor];

  cm.set(clamp(x + dx, 0, 49), clamp(y + dy, 0, 49), cost);
  cm.set(clamp(x, 0, 49), clamp(y + dy, 0, 49), cost);
  cm.set(clamp(x + dx, 0, 49), clamp(y, 0, 49), cost);

  return cm;
}

/**
 * Populate a cost matrix with all structures and creeps in the room
 */
function getCombatCostMatrix(
  roomName: string,
  creeps: string[],
  anchor?: AnchorDirection
): CostMatrix {
  const cpu = Game.cpu.getUsed();
  let cm = getTerrainCostMatrix(roomName, anchor);

  if (Game.rooms[roomName]) {
    cm = addStructuresToMatrix(Game.rooms[roomName], cm, anchor);
    cm = addCreepsToMatrix(Game.rooms[roomName], cm, creeps, anchor);
  }

  console.log(
    '[getCombatCostMatrix] CPU:',
    (Game.cpu.getUsed() - cpu).toFixed(3)
  );

  return cm;
}

function addCreepsToMatrix(
  room: Room,
  cm: CostMatrix,
  ignoreCreeps: string[],
  anchor?: AnchorDirection
): CostMatrix {
  for (const creep of room.find(FIND_CREEPS)) {
    if (!ignoreCreeps.includes(creep.name)) {
      let pos = creep.pos;

      // Mark where the creep is moving to this tick instead of where it is
      if (
        creep.my &&
        creep.memory._moveDir &&
        creep.memory._moveDir[0] === Game.time
      ) {
        const futurePos = creep.pos.positionAtDirection(
          creep.memory._moveDir[1]
        );
        if (futurePos) pos = futurePos;
      }

      cm.set(pos.x, pos.y, 0xff);

      if (anchor) {
        markOffsets(pos.x, pos.y, anchor, cm);
      }
    }
  }

  return cm;
}

function addStructuresToMatrix(
  room: Room,
  cm: CostMatrix,
  anchor?: AnchorDirection
): CostMatrix {
  let obstacles: _HasRoomPosition[] = [];

  for (const structure of room.find(FIND_STRUCTURES)) {
    if (structure instanceof StructureRampart) {
      if (structure.my || structure.isPublic) {
        continue;
      }
    } else if (
      structure instanceof StructureRoad ||
      structure instanceof StructureContainer
    ) {
      continue;
    }

    obstacles.push(structure);
  }

  for (const site of room.find(FIND_MY_CONSTRUCTION_SITES)) {
    if (
      !site.my ||
      site.structureType === STRUCTURE_CONTAINER ||
      site.structureType === STRUCTURE_ROAD ||
      site.structureType === STRUCTURE_RAMPART
    ) {
      continue;
    }

    obstacles.push(site);
  }

  for (const obstacle of obstacles) {
    cm.set(obstacle.pos.x, obstacle.pos.y, 0xff);
    if (anchor) {
      markOffsets(obstacle.pos.x, obstacle.pos.y, anchor, cm);
    }
  }

  return cm;
}

function visualizeCostMatrix(
  roomName: string,
  cm: CostMatrix,
  color = 'red'
): void {
  const visual = new RoomVisual(roomName);

  for (let x = 0; x < 50; x++) {
    for (let y = 0; y < 50; y++) {
      if (cm.get(x, y) === 0xff) {
        visual.circle(x, y, { radius: 0.3, fill: color, opacity: 0.5 });
      }
    }
  }
}

export function canFitSquad(
  pos: RoomPosition,
  anchor: AnchorDirection,
  ignoreCreeps: string[]
): boolean {
  const offsets = squadFormationOffsets[anchor];

  for (const offset of offsets) {
    const checkPos = new RoomPosition(
      pos.x + offset.x,
      pos.y + offset.y,
      pos.roomName
    );

    // Check terrain and structures
    if (!checkPos.isWalkable(true)) {
      return false;
    }

    // Check blocking creeps, taking other squad movement into account
    if (
      checkPos.findInRange(FIND_CREEPS, 1).find(creep => {
        if (!creep.my) return true;

        if (ignoreCreeps.includes(creep.name)) return false;

        // Friendly creeps on position and not moving this tick
        if (
          creep.pos.isEqualTo(pos) &&
          creep.memory._moveDir?.[0] !== Game.time
        ) {
          return true;
        }

        // Creeps adjacent to position but moving to it
        if (
          !creep.pos.isEqualTo(pos) &&
          creep.memory._moveDir?.[0] === Game.time &&
          creep.pos
            .positionAtDirection(creep.memory._moveDir[1])
            ?.isEqualTo(pos)
        ) {
          return true;
        }

        return false;
      })
    ) {
      return false;
    }
  }

  return true;
}

/** Returns nearest available anchor position to the provided RoomPosition */
export function closestSquadPosition(
  targetPos: RoomPosition,
  anchor: AnchorDirection,
  creeps: string[],
  /** Max range for front creep(s), not necessarily the anchor pos or all creeps */
  maxRange: number
): RoomPosition | undefined {
  // Check provided position first
  if (canFitSquad(targetPos, anchor, creeps)) {
    return targetPos;
  }

  const offsets = squadFormationOffsets[anchor];

  const positions = targetPos
    .getAdjacentPositions(maxRange + 1) // add 1 to account for different anchors
    .filter(
      checkPos =>
        canFitSquad(checkPos, anchor, creeps) &&
        // Filter out the +1 if all creeps are now outside range
        offsets.some(({ x, y }) =>
          targetPos.inRangeTo(checkPos.x + x, checkPos.y + y, maxRange)
        )
    );

  console.log(positions.length, 'adjacent positions found');

  if (!positions.length) return;

  return _.min(positions, checkPos =>
    _.sum(offsets.slice(0, creeps.length), ({ x, y }) =>
      targetPos.getLinearRangeTo(
        new RoomPosition(checkPos.x + x, checkPos.y + y, targetPos.roomName)
      )
    )
  );
}

// function* getAdjacentPositionsGenerator(pos: RoomPosition, range = 1):Generator<RoomPosition> {
//   const startX = Math.max(pos.x - range, 1);
//   const startY = Math.max(pos.y - range, 1);

//   for (let x = startX; x <= pos.x + range && x < 49; x++) {
//     for (let y = startY; y <= pos.y + range && y < 49; y++) {
//       if (x === pos.x && y === pos.y) continue;

//       if (new Room.Terrain(pos.roomName).get(x, y) !== TERRAIN_MASK_WALL) {
//         const newPos = new RoomPosition(x, y, pos.roomName);

//         if (newPos.isWalkable(true)) {
//           yield newPos;
//         }
//       }
//     }
//   }
// }
