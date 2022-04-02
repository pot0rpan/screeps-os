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
  | 'operator'
  | 'blinker'
  | 'guard';

interface BodyOpts {
  pattern: BodyPartConstant[];
  prefix?: BodyPartConstant[];
  suffix?: BodyPartConstant[];
  sizeLimit?: number;
}

export interface BodyType {
  [-1]?: BodyOpts;
  0: BodyOpts;
  1?: BodyOpts;
  3?: BodyOpts;
  ordered?: boolean;
}

export type BodyPartLimit = [BodyPartConstant, number];

export type BodyTier = -1 | 0 | 1 | 3;

const bodies: { [type in CreepType]: BodyType } = {
  harvester: {
    [-1]: {
      pattern: [WORK, WORK, MOVE],
      sizeLimit: 3,
    },
    0: {
      pattern: [WORK, WORK, MOVE],
      suffix: [CARRY],
      sizeLimit: 3,
    },
    ordered: true,
  },
  mineral_harvester: {
    0: {
      pattern: [WORK, WORK, WORK, WORK, MOVE],
    },
    ordered: true,
  },
  transporter: {
    [-1]: {
      pattern: [CARRY, MOVE],
    },
    0: {
      pattern: [CARRY, CARRY, MOVE],
    },
    ordered: true,
  },
  builder: {
    [-1]: {
      pattern: [WORK, CARRY, MOVE, MOVE],
    },
    0: {
      pattern: [WORK, CARRY, CARRY, MOVE, MOVE],
      sizeLimit: 8,
    },
    ordered: true,
  },
  upgrader: {
    [-1]: {
      pattern: [WORK, WORK, MOVE],
      suffix: [CARRY],
      sizeLimit: 12,
    },
    0: {
      pattern: [WORK, WORK, WORK, CARRY, MOVE, MOVE, WORK],
    },
    ordered: true,
  },
  mason: {
    [-1]: {
      pattern: [WORK, CARRY, MOVE],
    },
    0: {
      pattern: [WORK, WORK, WORK, CARRY, MOVE, MOVE],
      suffix: [MOVE, WORK],
    },
    ordered: true,
  },
  defender: {
    0: {
      pattern: [ATTACK, ATTACK, MOVE],
    },
    ordered: true,
  },
  scout: {
    0: {
      pattern: [MOVE],
      sizeLimit: 1,
    },
  },
  reserver: {
    0: {
      pattern: [MOVE, CLAIM],
      sizeLimit: 4,
    },
    ordered: true,
  },
  assassin: {
    [-1]: {
      pattern: [MOVE, ATTACK],
    },
    0: {
      pattern: [ATTACK, MOVE],
      suffix: [RANGED_ATTACK, MOVE, HEAL, MOVE],
      sizeLimit: 10,
    },
    ordered: true,
  },
  operator: {
    0: {
      pattern: [CARRY],
      sizeLimit: 16,
    },
  },
  blinker: {
    0: {
      // pattern: [TOUGH, RANGED_ATTACK, HEAL, MOVE, MOVE, MOVE],
      pattern: [MOVE],
      sizeLimit: 1,
    },
  },
  guard: {
    0: {
      pattern: [ATTACK, MOVE],
      sizeLimit: 1,
    },
  },
};

export class CreepBuilder {
  public static build(
    type: CreepType,
    energy: number,
    /** Soft limit for a single body part type, rounds up to favor > limit over < limit */
    limit?: BodyPartLimit,
    tier: BodyTier = 0
  ): { body: BodyPartConstant[]; cost: number } {
    return cacheInHeap(type + energy + limit + tier, () => {
      const defaults: Partial<BodyType[typeof tier]> = {
        sizeLimit: Number.MAX_SAFE_INTEGER,
        // ordered: false,
        prefix: [],
        suffix: [],
      };

      const opts = Object.assign(
        defaults,
        bodies[type][tier] || bodies[type][0]
      );

      const ordered = bodies[type].ordered;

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

      if (ordered) {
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
