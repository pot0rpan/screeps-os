export type CreepType = 'harvester' | 'transporter' | 'builder' | 'upgrader';

export type BodyType = {
  pattern: BodyPartConstant[];
  prefix?: BodyPartConstant[];
  suffix?: BodyPartConstant[];
  sizeLimit?: number;
  ordered?: boolean;
};

const bodies: { [type in CreepType]: BodyType } = {
  harvester: { pattern: [WORK], suffix: [CARRY, MOVE], sizeLimit: 6 },
  transporter: { pattern: [CARRY, MOVE] },
  builder: { pattern: [WORK, CARRY, MOVE], suffix: [MOVE], sizeLimit: 8 },
  upgrader: { pattern: [WORK], suffix: [CARRY, MOVE], sizeLimit: 15 },
};

function bodyCost(bodyParts: BodyPartConstant[]): number {
  return _.sum(bodyParts, part => BODYPART_COST[part]);
}

export class CreepBuilder {
  public build(
    type: CreepType,
    energy: number
  ): { body: BodyPartConstant[]; cost: number } {
    const defaults: Partial<BodyType> = {
      sizeLimit: Infinity,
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
      opts.sizeLimit!,
      Math.floor((energy - prefixCost - suffixCost) / patternCost),
      Math.floor(
        (50 - opts.prefix!.length - opts.suffix!.length) / opts.pattern.length
      )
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
  }
}
