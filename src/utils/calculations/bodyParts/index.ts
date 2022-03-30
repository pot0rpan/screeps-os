import { BodyTier, CreepBuilder, CreepType } from 'classes/CreepBuilder';
import { BoostedPartAction } from './getEffectiveBodyParts';

/** Get the amount of work the provided creeps can do each tick. */
export function workRate(
  creeps: string[],
  part: BodyPartConstant,
  action: BoostedPartAction,
  power = 1
): number {
  return (
    _.sum(
      creeps,
      name => Game.creeps[name]?.getEffectiveBodyparts(part, action) || 0
    ) * power
  );
}

/** Get the minimum amount of creeps needed for the body part count */
export function creepsNeeded(
  creepType: CreepType,
  energy: number,
  part: BodyPartConstant,
  partsNeeded: number,
  tier: BodyTier = 0
) {
  const maxCarryPerCreep = _.sum(
    CreepBuilder.build(creepType, energy, undefined, tier).body,
    p => (p === part ? 1 : 0)
  );

  return Math.ceil(partsNeeded / maxCarryPerCreep);
}
