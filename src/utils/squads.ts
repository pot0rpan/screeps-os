import { cacheForTicks } from './cache';
import { TravelToOptions } from './Traveler';

const squadFormationOffsets = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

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
export function inSquadFormation(creeps: Creep[]): boolean {
  const anchorPos = creeps[0].pos;

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];

    if (creep.pos.isNearEdge(2)) continue;

    if (
      creep.pos.x !== anchorPos.x + squadFormationOffsets[i].x ||
      creep.pos.y !== anchorPos.y + squadFormationOffsets[i].y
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

export function formSquad(creeps: Creep[]): void {
  const anchorCreep = creeps[0];

  for (let i = 0; i < creeps.length && i < squadFormationOffsets.length; i++) {
    const creep = creeps[i];

    const targetPos = new RoomPosition(
      clamp(anchorCreep.pos.x + squadFormationOffsets[i].x, 0, 49),
      clamp(anchorCreep.pos.y + squadFormationOffsets[i].y, 0, 49),
      anchorCreep.pos.roomName
    );

    if (!targetPos.isWalkable(creeps.map(creep => creep.name))) {
      const newAnchorPos = anchorCreep.pos.getAdjacentPositions(
        1,
        false,
        false
      )[0];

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
        creep.travelTo(targetPos, { ignoreCreeps: false });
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

export function squadMove(
  creeps: Creep[],
  pos: RoomPosition,
  opts: TravelToOptions = {}
): void {
  if (!inSquadFormation(creeps)) {
    return formSquad(creeps);
  }

  if (creeps.find(creep => creep.fatigue)) return;

  const roomCallback: PathFinderOpts['roomCallback'] = (roomName: string) => {
    if (Game.rooms[roomName]) {
      return getSquadCostMatrix(Game.rooms[roomName], creeps);
    }
    return new PathFinder.CostMatrix();
  };

  const ret = PathFinder.search(
    creeps[0].pos,
    { pos, range: opts.range || 0 },
    {
      maxRooms: opts.maxRooms,
      plainCost: opts.offRoad ? 1 : opts.ignoreRoads ? 1 : 2,
      swampCost: opts.offRoad ? 1 : opts.ignoreRoads ? 5 : 10,
      roomCallback,
    }
  );

  if (ret.incomplete) {
    console.log('[squadMove]: Incomplete path!');
    return;
  }

  if (ret.path.length) {
    const nextPos = ret.path[0];
    const direction = creeps[0].pos.getDirectionTo(nextPos);

    for (const creep of creeps) {
      creep.move(direction);
    }
  }
}

const squadCmOffsets = {
  [TOP_LEFT]: { dx: -1, dy: -1 },
  // [TOP_RIGHT]: { dx: 1, dy: -1 },
  // [BOTTOM_LEFT]: { dx: -1, dy: 1 },
  // [BOTTOM_RIGHT]: { dx: 1, dy: 1 },
};

export function getSquadCostMatrix(
  room: Room,
  creeps: Creep[]
  // anchorPos: TOP_LEFT // | TOP_RIGHT | BOTTOM_LEFT | BOTTOM_RIGHT
): CostMatrix {
  const cpu = Game.cpu.getUsed();

  const squadCm = cacheForTicks(room.name + creeps.toString(), 5, () => {
    const cm = getCombatCostMatrix(room);

    // Remove squad creeps, already know it's walkable if we're there
    for (const creep of creeps) {
      cm.set(creep.pos.x, creep.pos.y, 1);
    }

    const { dx, dy } = squadCmOffsets[TOP_LEFT];

    // Clone it so we don't offset other offsets and make the entire thing 0xff
    const squadCm = cm.clone();
    const terrain = new Room.Terrain(room.name);
    // Add offsets
    for (let x = 0; x < 50; x++) {
      for (let y = 0; y < 50; y++) {
        if (cm.get(x, y) >= 0xff || terrain.get(x, y) === TERRAIN_MASK_WALL) {
          room.visual.circle(x + dx, y + dy, { radius: 0.3, fill: 'red' });
          room.visual.circle(x, y + dy, { radius: 0.3, fill: 'red' });
          room.visual.circle(x + dx, y, { radius: 0.3, fill: 'red' });
          squadCm.set(clamp(x + dx, 0, 49), clamp(y + dy, 0, 49), 0xff);
          squadCm.set(clamp(x, 0, 49), clamp(y + dy, 0, 49), 0xff);
          squadCm.set(clamp(x + dx, 0, 49), clamp(y, 0, 49), 0xff);
        }
      }
    }

    return squadCm;
  });

  console.log(
    '[getSquadCostMatrix] CPU:',
    (Game.cpu.getUsed() - cpu).toFixed(3)
  );

  return squadCm;
}

function clamp(num: number, min: number, max: number): number {
  return Math.min(Math.max(num, min), max);
}

function getStructureMatrix(room: Room): CostMatrix {
  return cacheForTicks(room.name + '_structureMatrix', 10, () =>
    addStructuresToMatrix(room, new PathFinder.CostMatrix())
  );
}

/**
 * Populate a cost matrix with all structures and creeps in the room
 */
function getCombatCostMatrix(room: Room): CostMatrix {
  let cm = getStructureMatrix(room);

  cm = addCreepsToMatrix(room, cm);

  return cm;
}

function addCreepsToMatrix(room: Room, cm: CostMatrix): CostMatrix {
  cm = cm.clone();

  for (const creep of room.find(FIND_CREEPS)) {
    cm.set(creep.pos.x, creep.pos.y, 0xff);
  }

  return cm;
}

function addStructuresToMatrix(room: Room, cm: CostMatrix): CostMatrix {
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
  }

  return cm;
}
