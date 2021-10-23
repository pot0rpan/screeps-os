export function json(object: Object): string {
  return JSON.stringify(object, null, 2);
}

export function ex(object: Object): void {
  console.log(json(object));
}

export function isNthTick(mod: number): boolean {
  return Game.time % mod === 0;
}
