import { Codec } from './utf15';

let uniqueIdForTickTick = 0;
let uniqueIdForTickCount = 0;

function getUniqueIdForTick(): string {
  if (uniqueIdForTickTick !== Game.time) {
    uniqueIdForTickTick = Game.time;
    uniqueIdForTickCount = 0;
  }

  return '' + uniqueIdForTickCount++;
}

// 0-16383, only use 0-9999
const gameTimeCodec = new Codec({ depth: 14 });

/** Name comprised of Game.time and an extra unique counter that gets reset each tick */
export function getUniqueNameForTick(): string {
  return gameTimeCodec.encode(Game.time % 10000) + getUniqueIdForTick();
}
