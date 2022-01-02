import { cacheInHeap } from 'utils/cache';
import { bodyCost } from 'utils/calculations/energy';

export type CreepType =
  | 'harvester'
  | 'mineral_harvester'
  | 'transporter'
  | 'builder'
  | 'upgrader'
  | 'mason'
  | 'defender'
  | 'scout'
  | 'reserver'
  | 'assassin'
  | 'operator';

export type BodyType = {
  pattern: BodyPartConstant[];
  prefix?: BodyPartConstant[];
  suffix?: BodyPartConstant[];
  sizeLimit?: number;
  ordered?: boolean;
};

export type BodyPartLimit = [BodyPartConstant, number];

const bodies: { [type in CreepType]: BodyType } = {
  harvester: {
    pattern: [WORK, WORK, MOVE],
    suffix: [CARRY],
    sizeLimit: 3,
    ordered: true,
  },
  mineral_harvester: { pattern: [WORK, WORK, WORK, WORK, MOVE], ordered: true },
  transporter: { pattern: [CARRY, CARRY, MOVE], ordered: true },
  builder: {
    pattern: [WORK, CARRY, CARRY, MOVE],
    suffix: [MOVE],
    sizeLimit: 8,
    ordered: true,
  },
  upgrader: {
    pattern: [WORK, WORK, MOVE],
    suffix: [CARRY],
    sizeLimit: 8,
    ordered: true,
  },
  mason: {
    pattern: [WORK, CARRY, MOVE],
    ordered: true,
  },
  defender: { pattern: [ATTACK, MOVE], ordered: true },
  scout: { pattern: [MOVE], sizeLimit: 1 },
  reserver: { pattern: [MOVE, CLAIM], sizeLimit: 3, ordered: true },
  assassin: {
    pattern: [ATTACK, MOVE],
    suffix: [HEAL, MOVE],
    sizeLimit: 10,
    ordered: true,
  },
  operator: { pattern: [CARRY], sizeLimit: 16 },
};

export class CreepBuilder {
  public static build(
    type: CreepType,
    energy: number,
    /** Soft limit for a single body part type, rounds up to favor > limit over < limit */
    limit?: BodyPartLimit
  ): { body: BodyPartConstant[]; cost: number } {
    return cacheInHeap(type + energy + limit, () => {
      const defaults: Partial<BodyType> = {
        sizeLimit: Number.MAX_SAFE_INTEGER,
        ordered: false,
        prefix: [],
        suffix: [],
      };
      const opts = Object.assign(defaults, bodies[type]) as BodyType;

      const body: BodyPartConstant[] = [];
      const prefixCost = bodyCost(opts.prefix!);
      const suffixCost = bodyCost(opts.suffix!);
      const patternCost = bodyCost(opts.pattern);
      const numRepeats = Math.min(
        // Size limit
        opts.sizeLimit || Infinity,
        // Energy limit
        Math.floor((energy - prefixCost - suffixCost) / patternCost),
        // 50 part max limit
        Math.floor(
          (50 - opts.prefix!.length - opts.suffix!.length) / opts.pattern.length
        ),
        // `limit` limit if provided
        limit
          ? Math.ceil(
              limit[1] /
                _.sum(opts.pattern, part => (part === limit[0] ? 1 : 0))
            )
          : Number.MAX_SAFE_INTEGER
      );

      if (numRepeats === 0) return { body: [], cost: 0 };

      if (opts.prefix!.length) {
        for (const part of opts.prefix!) {
          body.push(part);
        }
      }

      if (opts.ordered) {
        for (const part of opts.pattern) {
          for (let i = 0; i < numRepeats; i++) {
            body.push(part);
          }
        }
      } else {
        for (let i = 0; i < numRepeats; i++) {
          body.push(...opts.pattern);
        }
      }

      if (opts.suffix!.length) {
        for (const part of opts.suffix!) {
          body.push(part);
        }
      }

      return { body, cost: bodyCost(body) };
    });
  }
}
