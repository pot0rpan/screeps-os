export function json(object: Object): string {
  return JSON.stringify(object, null, 2);
}

export function ex(object: Object): void {
  console.log(json(object));
}

export function isNthTick(mod: number): boolean {
  return Game.time % mod === 0;
}

export function isSim(): boolean {
  return !!Game.rooms.sim;
}

export function isMMO(): boolean {
  return !isSim() && !isPserver();
}

export function isPserver(): boolean {
  return !isSim() && Game.cpu.generatePixel === undefined;
}

export function getUsername(): string | undefined {
  for (const id in Game.constructionSites) {
    const site = Game.getObjectById(id as Id<ConstructionSite>);
    if (site) return site.owner.username;
  }

  for (const name in Game.creeps) {
    const creep = Game.creeps[name];
    if (creep) return creep.owner.username;
  }

  for (const id in Game.structures) {
    const struct = Game.getObjectById(id as Id<AnyOwnedStructure>);
    // Should be owned, but just to be sure since docs just say Structure
    if (struct?.owner) return struct.owner.username;
  }

  return;
}

export function clamp(num: number, min: number, max: number): number {
  return Math.min(Math.max(num, min), max);
}

export function formatInt(unit: string, num: number): string {
  num = Math.round(num);

  if (num < 1000) {
    return num + ' ' + unit;
  } else if (num < 1000000) {
    return _.round(num / 1000, 1) + ' k' + unit;
  } else {
    return _.round(num / 1000000, 1) + ' M' + unit;
  }
}

export function formatBytes(num: number): string {
  return formatInt('B', num);
}

export function resetMemory(): void {
  for (const prop in Memory) {
    delete Memory[prop as keyof Memory];
  }
  Memory.creeps = {};
  Memory.spawns = {};
  Memory.rooms = {};
  Memory.flags = {};
}

/** Amount this dropped resource will lose each tick due to decay */
export function decayAmountPerTick(resourceAmount: number): number {
  return Math.ceil(resourceAmount / ENERGY_DECAY);
}
