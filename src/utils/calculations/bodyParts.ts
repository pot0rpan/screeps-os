/** Get the amount of work the provided creeps can do each tick. */
export function workRate(
  creeps: string[],
  part: BodyPartConstant,
  power = 1
): number {
  return (
    _.sum(creeps, name => Game.creeps[name]?.getActiveBodyparts(part) || 0) *
    power
  );
}
