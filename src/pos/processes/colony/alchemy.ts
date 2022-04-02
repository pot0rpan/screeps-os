import { FlagCache } from 'classes/FlagCache';
import { BOOST_TYPE_COMPOUNDS, isTier3, LabReaction } from 'classes/Labs';
import { config } from 'config';
import { combineStores } from 'utils/structure';
import { ProcessType } from '..';
import { LifetimeAlchemistProcessData } from '../lifetime/alchemist';
import { ColonySubProcess, ColonySubProcessData } from './colony';

const MIN_REACTION_AMOUNT = 1000;

function targetCompoundAmount(compound: MineralCompoundConstant): number {
  switch (compound.length) {
    case 4:
      // T2
      return 10000;
    case 5:
      // T3
      return 15000;
    default:
      // T1 and unknown
      return 5000;
  }
}

// T1: base mineral + O (alkalide) or H (acid)
// T2: T1 + OH
// T3: T2 + X

const T2_COMPOUND = RESOURCE_HYDROXIDE;

const compoundsToStock: MineralCompoundConstant[] = [
  RESOURCE_GHODIUM,
  RESOURCE_ZYNTHIUM_KEANITE,
  RESOURCE_UTRIUM_LEMERGITE,
  ..._.flatten(Object.values(BOOST_TYPE_COMPOUNDS)),
  T2_COMPOUND,
].sort((a, b) => b.length - a.length);

export const COMPOUND_INGREDIENTS: Record<
  MineralCompoundConstant,
  [ResourceConstant, ResourceConstant]
> = {
  [RESOURCE_HYDROXIDE]: [RESOURCE_HYDROGEN, RESOURCE_OXYGEN],
  [RESOURCE_ZYNTHIUM_KEANITE]: [RESOURCE_ZYNTHIUM, RESOURCE_KEANIUM],
  [RESOURCE_UTRIUM_LEMERGITE]: [RESOURCE_UTRIUM, RESOURCE_LEMERGIUM],
  [RESOURCE_GHODIUM]: [RESOURCE_ZYNTHIUM_KEANITE, RESOURCE_UTRIUM_LEMERGITE],

  [RESOURCE_UTRIUM_HYDRIDE]: [RESOURCE_UTRIUM, RESOURCE_HYDROGEN],
  [RESOURCE_UTRIUM_OXIDE]: [RESOURCE_UTRIUM, RESOURCE_OXYGEN],
  [RESOURCE_KEANIUM_HYDRIDE]: [RESOURCE_KEANIUM, RESOURCE_HYDROGEN],
  [RESOURCE_KEANIUM_OXIDE]: [RESOURCE_KEANIUM, RESOURCE_OXYGEN],
  [RESOURCE_LEMERGIUM_HYDRIDE]: [RESOURCE_LEMERGIUM, RESOURCE_HYDROGEN],
  [RESOURCE_LEMERGIUM_OXIDE]: [RESOURCE_LEMERGIUM, RESOURCE_OXYGEN],
  [RESOURCE_ZYNTHIUM_HYDRIDE]: [RESOURCE_ZYNTHIUM, RESOURCE_HYDROGEN],
  [RESOURCE_ZYNTHIUM_OXIDE]: [RESOURCE_ZYNTHIUM, RESOURCE_OXYGEN],
  [RESOURCE_GHODIUM_HYDRIDE]: [RESOURCE_GHODIUM, RESOURCE_HYDROGEN],
  [RESOURCE_GHODIUM_OXIDE]: [RESOURCE_GHODIUM, RESOURCE_OXYGEN],

  [RESOURCE_UTRIUM_ACID]: [RESOURCE_UTRIUM_HYDRIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_UTRIUM_ALKALIDE]: [RESOURCE_UTRIUM_OXIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_KEANIUM_ACID]: [RESOURCE_KEANIUM_HYDRIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_KEANIUM_ALKALIDE]: [RESOURCE_KEANIUM_OXIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_LEMERGIUM_ACID]: [RESOURCE_LEMERGIUM_HYDRIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_LEMERGIUM_ALKALIDE]: [RESOURCE_LEMERGIUM_OXIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_ZYNTHIUM_ACID]: [RESOURCE_ZYNTHIUM_HYDRIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_ZYNTHIUM_ALKALIDE]: [RESOURCE_ZYNTHIUM_OXIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_GHODIUM_ACID]: [RESOURCE_GHODIUM_HYDRIDE, RESOURCE_HYDROXIDE],
  [RESOURCE_GHODIUM_ALKALIDE]: [RESOURCE_GHODIUM_OXIDE, RESOURCE_HYDROXIDE],

  [RESOURCE_CATALYZED_UTRIUM_ACID]: [RESOURCE_UTRIUM_ACID, RESOURCE_CATALYST],
  [RESOURCE_CATALYZED_UTRIUM_ALKALIDE]: [
    RESOURCE_UTRIUM_ALKALIDE,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_KEANIUM_ACID]: [RESOURCE_KEANIUM_ACID, RESOURCE_CATALYST],
  [RESOURCE_CATALYZED_KEANIUM_ALKALIDE]: [
    RESOURCE_KEANIUM_ALKALIDE,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_LEMERGIUM_ACID]: [
    RESOURCE_LEMERGIUM_ACID,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE]: [
    RESOURCE_LEMERGIUM_ALKALIDE,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_ZYNTHIUM_ACID]: [
    RESOURCE_ZYNTHIUM_ACID,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_ZYNTHIUM_ALKALIDE]: [
    RESOURCE_ZYNTHIUM_ALKALIDE,
    RESOURCE_CATALYST,
  ],
  [RESOURCE_CATALYZED_GHODIUM_ACID]: [RESOURCE_GHODIUM_ACID, RESOURCE_CATALYST],
  [RESOURCE_CATALYZED_GHODIUM_ALKALIDE]: [
    RESOURCE_GHODIUM_ALKALIDE,
    RESOURCE_CATALYST,
  ],
};

export interface AlchemyManagementProcessData extends ColonySubProcessData {
  alchemists: string[];
}

export class AlchemyManagementProcess extends ColonySubProcess<AlchemyManagementProcessData> {
  type: ProcessType = 'ALCHEMY';

  run(): void {
    if (!this.colony?.room.terminal?.isActive() || !this.getColonyProcess()) {
      this.complete = true;
      return;
    }

    // Check in case we're still building labs at early RCL 6
    // First 2 built are input labs, so we need to wait for all 3
    if (this.colony.labs.length < 3) {
      return;
    }

    this.visualize();

    // Spawn 1 alchemist if we have stuff to do
    this.handleAlchemistSpawning();

    let reaction = this.colony.alchemy.getCurrentReaction();

    // Keep terminal stocked with as many resource types we can make with what we have
    if (!reaction) {
      reaction = this.getNextReaction();
      if (!reaction) return;

      this.colony.alchemy.setCurrentReaction(reaction);
    }

    this.runReactions(reaction);
  }

  private handleAlchemistSpawning(): void {
    // Remove dead creeps
    this.data.alchemists = this.data.alchemists.filter(
      name => Game.creeps[name]
    );

    //? If we only spawn _after_ boost request, boostee will have to wait for alchemist to spawn
    if (
      !this.data.alchemists.length /* &&
      (this.colony?.alchemy.getCurrentReaction() ||
        this.colony?.alchemy.getBoostQueue().length) */
    ) {
      const creepName = this.spawnCreep(
        this.name + 'alchemist',
        'C',
        'transporter',
        config.priority.ALCHEMIST,
        this.name,
        { limit: [CARRY, 4] }
      );

      if (creepName) {
        this.data.alchemists.push(creepName);
        this.kernel.spawnProcess<LifetimeAlchemistProcessData>(
          'ALCHEMIST',
          'lifetime-' + creepName,
          config.priority.RESERVER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony?.removeFromSpawnQueue(this.name + 'alchemist');
    }
  }

  /**
   * Only call when previous reaction is completed and stored in the terminal.
   * Input labs can be left full at this point since they might be correct for the next reaction
   */
  private getNextReaction(): LabReaction | undefined {
    if (this.colony?.memory.abandon) return;

    const terminal = this.colony!.room.terminal!;

    const allAlchemyStores = combineStores(terminal, ...this.colony!.labs);
    const shouldMakeT3 = this.colony!.rcl >= 7;

    for (const compound of compoundsToStock) {
      // Takes way too long with only 2 output labs
      if (!shouldMakeT3 && isTier3(compound)) {
        continue;
      }

      const amountNeeded =
        targetCompoundAmount(compound) - (allAlchemyStores[compound] || 0);

      // Do we already have enough made?
      if (amountNeeded <= 0) continue;

      const [resA, resB] = COMPOUND_INGREDIENTS[compound];

      // Get max amount we can make with available input resources
      let amount = Math.min(
        terminal.store.getUsedCapacity(resA),
        terminal.store.getUsedCapacity(resB),
        amountNeeded
      );

      // Round down to the next multiple of 5, unless it already is
      amount -= amount % 5;

      // Max of lab capacity
      amount = Math.min(amount, LAB_MINERAL_CAPACITY);

      // Is this enough to be worth making?
      if (amount < MIN_REACTION_AMOUNT) continue;

      // Make it!
      return {
        ingredient1: resA,
        ingredient2: resB,
        output: compound,
        amount,
      };
    }

    return;
  }

  private runReactions(reaction: LabReaction): void {
    if (!reaction) return;

    const outputLabs = this.colony!.outputLabs;

    // Early return if any labs in cooldown, keeps them in sync
    if (outputLabs.find(lab => lab.cooldown)) return;

    const { ingredient1, ingredient2, output } = reaction;
    const [labInA, labInB] = this.colony!.inputLabs;

    let inputRemaining = Math.min(
      labInA.store.getUsedCapacity(ingredient1) || 0,
      labInB.store.getUsedCapacity(ingredient2) || 0
    );

    for (const labOut of outputLabs) {
      // Bail if we're already using all available input lab resources this tick
      if (inputRemaining < LAB_REACTION_AMOUNT) {
        return;
      }

      if (labOut.cooldown) {
        continue;
      }

      if (labOut.mineralType && labOut.mineralType !== output) {
        continue;
      }

      if (
        (labOut.store.getFreeCapacity(output) ?? LAB_MINERAL_CAPACITY) <
        LAB_REACTION_AMOUNT
      ) {
        continue;
      }

      labOut.runReaction(labInA, labInB);
      inputRemaining -= LAB_REACTION_AMOUNT;
    }
  }

  private visualize(): void {
    if (!FlagCache.getByType('VISUALIZE_LABS', this.colony!.roomName).length) {
      return;
    }

    const visual = new RoomVisual(this.colony!.roomName);

    for (const lab of this.colony!.labs) {
      if (lab.mineralType) {
        visual.resource(lab.mineralType, lab.pos.x, lab.pos.y);
      }
    }
    let y = 6;

    const reaction = this.colony?.alchemy.getCurrentReaction();
    if (reaction) {
      const rightText = (text: string) =>
        visual.text(text, 48, y++, { align: 'right' });

      rightText('Lab Reaction');
      rightText(reaction.amount + ' ' + reaction.output);
      rightText(
        'ETA: ' +
          (reaction.amount /
            (this.colony!.outputLabs.length * LAB_REACTION_AMOUNT)) *
            REACTION_TIME[reaction.output]
      );
    }

    const boostQueue = this.colony!.alchemy.getBoostQueue();

    if (boostQueue.length) {
      y += 0.5;
      visual.text('Boost Requests', 48, y++, { align: 'right' });

      const byCreep = _.groupBy(boostQueue, 'creep');
      for (const creep in byCreep) {
        const reqs = byCreep[creep];
        visual.text(
          creep +
            ': ' +
            reqs
              .map(
                req =>
                  req.amount + ' ' + req.compound + (req.lab ? ' ✅' : ' ❌')
              )
              .join(', '),
          48,
          y++,
          { align: 'right' }
        );
      }
    }
  }
}
