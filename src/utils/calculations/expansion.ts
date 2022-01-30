import { CreepBuilder } from 'classes/CreepBuilder';
import { RoomIntel } from 'classes/RoomIntel';
import { config } from 'config';
import { cacheInHeap } from 'utils/cache';
import { carryPartsNeeded } from './transportation';

declare global {
  interface RoomMemory {
    /** Tick this outpost room was abandoned due to hostiles, used for trying to use again after a delay */
    abandoned?: number;
  }
}

const AVOID = -1;

export function shouldStillAbandon(roomName: string): boolean {
  if (Memory.rooms[roomName]?.abandoned) {
    if (
      Game.time - (Memory.rooms[roomName].abandoned || 0) <
      config.ABANDON_OUTPOSTS_TICKS
    ) {
      return true;
    } else {
      delete Memory.rooms[roomName].abandoned;
    }
  }

  return false;
}

/**
 * Returns energy/tick we can expect to bring in with this room,
 * accounting for creep cost
 */
export function scoreRoomAsOutpost(
  roomName: string,
  bunkerCenter: RoomPosition
): { energy: number; spawnTime: number } {
  const mem = Memory.rooms[roomName];

  const ret = { energy: AVOID, spawnTime: 0 };

  // Avoid if not scouted
  if (!mem) {
    return ret;
  }

  // Avoid if recently abandoned due to hostiles
  if (shouldStillAbandon(roomName)) {
    return ret;
  }

  const intel = new RoomIntel(roomName);

  // Avoid highway and Invader rooms (for now?)
  if (!intel.controller) {
    return ret;
  }

  // Avoid already owned or reserved rooms
  if (
    intel.controller.owner ||
    (intel.controller.reservation &&
      intel.controller.reservation.username !== Memory.username)
  ) {
    return ret;
  }

  for (const source of intel.sources) {
    // Calculate energy/tick we can get from sources
    ret.energy += SOURCE_ENERGY_CAPACITY / ENERGY_REGEN_TIME; // TODO: Update if we decide to use SK rooms

    // Subtract harvester cost/tick, give high energy to ensure full size creep
    const harvester = CreepBuilder.build('harvester', 10000);
    ret.energy -= harvester.cost / CREEP_LIFE_TIME;
    ret.spawnTime += harvester.body.length * CREEP_SPAWN_TIME;

    // Subtract transporter cost needed
    // Assume transporters will always be 2:1 CARRY:MOVE
    // We'll probably need more than 1 creep, so CreepBuilder isn't a great choice here
    const carryParts = carryPartsNeeded(10, bunkerCenter, source.pos);

    const transportersCost =
      BODYPART_COST[CARRY] * carryParts +
      BODYPART_COST[MOVE] * (carryParts / 2);

    ret.energy -= transportersCost / CREEP_LIFE_TIME;
    ret.spawnTime += carryParts * 1.5 * CREEP_SPAWN_TIME;
  }

  // Subtract the energy cost of CLAIM parts needed per tick
  ret.energy -=
    (BODYPART_COST[CLAIM] + BODYPART_COST[MOVE]) /
    (CREEP_CLAIM_LIFE_TIME -
      getTravelDistance(bunkerCenter, intel.controller.pos, 1));

  ret.spawnTime += [CLAIM, MOVE].length * CREEP_SPAWN_TIME;

  return ret;
}

function getTravelDistance(
  from: RoomPosition,
  to: RoomPosition,
  range = 1
): number {
  return PathFinder.search(from, { pos: to, range }).cost;
}

export function getReachableAdjacentRooms(roomName: string): string[] {
  return cacheInHeap('getReachableAdjacentRooms_' + roomName, () => {
    const exits = Object.values(Game.map.describeExits(roomName));

    const rooms = new Set(exits);

    for (const adjacentRoom of exits) {
      for (const adjRoomName of Object.values(
        Game.map.describeExits(adjacentRoom)
      )) {
        if (
          adjRoomName !== roomName &&
          Game.map.getRoomLinearDistance(roomName, adjRoomName) === 1
        ) {
          rooms.add(adjRoomName);
        }
      }
    }

    return [...rooms];
  });
}
