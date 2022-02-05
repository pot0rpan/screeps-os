type WorkBoostAction =
  | 'harvest'
  | 'build'
  | 'repair'
  | 'dismantle'
  | 'upgradeController';

type AttackBoostAction = 'attack';

type RangedAttackBoostAction = 'rangedAttack' | 'rangedMassAttack';

type HealBoostAction = 'heal' | 'rangedHeal';

type CarryBoostAction = 'capacity';

type MoveBoostAction = 'fatigue';

type ToughBoostAction = 'damage';

export type BoostedPartAction =
  | WorkBoostAction
  | AttackBoostAction
  | RangedAttackBoostAction
  | HealBoostAction
  | CarryBoostAction
  | MoveBoostAction
  | ToughBoostAction;

// Better typing for `BOOSTS` constant usage here
type Boosts = Partial<
  Record<
    BodyPartConstant,
    Partial<
      Record<
        MineralCompoundConstant,
        Partial<Record<BoostedPartAction, number>>
      >
    >
  >
>;

const boosts: Boosts = BOOSTS;

export function getEffectiveBodyparts(
  creep: Creep,
  partType: BodyPartConstant,
  action: BoostedPartAction
): number {
  let effectiveParts = 0;

  for (const part of creep.body) {
    if (part.type !== partType) continue;

    // If not boosted add 1
    if (typeof part.boost !== 'string') {
      effectiveParts++;
      continue;
    }

    // Part is boosted, add boost multiplier from `BOOSTS` constant
    effectiveParts +=
      boosts[partType]?.[part.boost as MineralCompoundConstant]?.[action] || 1;
  }

  return Math.round(effectiveParts);
}

declare var global: any;
global.getEffectiveBodyparts = getEffectiveBodyparts;
