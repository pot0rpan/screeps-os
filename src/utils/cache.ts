let cacheInTickCache: { [key: string]: any } = {};
let cacheInTickTick = 0;

/**
 * Stores the computed value for the duration of the tick.
 *
 * @param key The key to store the value under (must be unique)
 * @param create A function that returns the value to store, will only be called once in a tick.
 * https://github.com/Arcath/screeps-fns/blob/master/src/cache-in-tick/index.ts
 */
export function cacheInTick<T>(key: string, create: () => T): T {
  if (cacheInTickTick !== Game.time) {
    cacheInTickCache = {};
    cacheInTickTick = Game.time;
  }

  if (!cacheInTickCache[key]) {
    cacheInTickCache[key] = create();
  }

  return cacheInTickCache[key];
}

let cacheInHeapCache: { [key: string]: any } = {};

/**
 * Stores the computed value until the next global reset.
 *
 * @param key The key to store the value under (must be unique)
 * @param create A function that returns the value to store, will only be called once in a tick.
 */
export function cacheInHeap<T>(key: string, create: () => T): T {
  if (!cacheInHeapCache[key]) {
    cacheInHeapCache[key] = create();
  }

  return cacheInHeapCache[key];
}
