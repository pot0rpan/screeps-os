import { CreepBuilder } from 'classes/CreepBuilder';
import { RoomIntel } from 'classes/RoomIntel';
import { config } from 'config';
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
): number {
  const mem = Memory.rooms[roomName];

  // Avoid if not scouted
  if (!mem) return AVOID;

  // Avoid if recently abandoned due to hostiles
  if (shouldStillAbandon(roomName)) {
    return AVOID;
  }

  const intel = new RoomIntel(roomName);
  let score = 0;

  // Avoid highway and Invader rooms (for now?)
  if (!intel.controller) return AVOID;

  // Avoid already owned or reserved rooms
  if (intel.controller.owner || intel.controller.reservation) return AVOID;

  for (const source of intel.sources) {
    // Calculate energy/tick we can get from sources
    score += SOURCE_ENERGY_CAPACITY / ENERGY_REGEN_TIME; // TODO: Update if we decide to use SK rooms

    // Subtract harvester cost/tick, give high energy to ensure full size creep
    score -= CreepBuilder.build('harvester', 10000).cost / CREEP_LIFE_TIME;

    // Subtract transporter cost needed
    // Assume transporters will always be 2:1 CARRY:MOVE
    // We'll probably need more than 1 creep, so CreepBuilder isn't a great choice here
    const carryParts = carryPartsNeeded(10, bunkerCenter, source.pos);

    const transportersCost =
      BODYPART_COST[CARRY] * carryParts +
      BODYPART_COST[MOVE] * (carryParts / 2);

    score -= transportersCost / CREEP_LIFE_TIME;
  }

  // Subtract the energy cost of CLAIM parts needed per tick
  score -=
    (BODYPART_COST[CLAIM] + BODYPART_COST[MOVE]) /
    (CREEP_CLAIM_LIFE_TIME -
      getTravelDistance(bunkerCenter, intel.controller.pos, 1));

  return score;
}

function getTravelDistance(
  from: RoomPosition,
  to: RoomPosition,
  range = 1
): number {
  return PathFinder.search(from, { pos: to, range }).cost;
}
