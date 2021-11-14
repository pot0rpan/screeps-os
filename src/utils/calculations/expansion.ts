import { RoomIntel } from 'classes/RoomIntel';
import { config } from 'config';

declare global {
  interface RoomMemory {
    /** Tick this outpost room was abandoned due to hostiles, used for trying to use again after a delay */
    abandoned?: number;
  }
}

const SOURCE_SCORE = 100;
const DISTANCE_COST = 0.5;
const AVOID = Number.MIN_SAFE_INTEGER;

export function shouldStillAbandon(roomName: string): boolean {
  if (Memory.rooms[roomName].abandoned) {
    if (
      Game.time - Memory.rooms[roomName].abandoned! <
      config.ABANDON_OUTPOSTS_TICKS
    ) {
      return true;
    } else {
      delete Memory.rooms[roomName].abandoned;
    }
  }

  return false;
}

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

  // Add sources to score, subtracting travel cost
  for (const source of intel.sources) {
    score += SOURCE_SCORE;
    score -= getTravelDistance(bunkerCenter, source.pos) * DISTANCE_COST;
  }

  return score;
}

function getTravelDistance(
  from: RoomPosition,
  to: RoomPosition,
  range = 1
): number {
  return PathFinder.search(from, { pos: to, range }).cost;
}
