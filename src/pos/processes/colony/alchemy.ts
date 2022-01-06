import { FlagCache } from 'classes/FlagCache';
import { LabReaction } from 'classes/Labs';
import { config } from 'config';
import { combineStores } from 'utils/structure';
import { ProcessType } from '..';
import { LifetimeAlchemistProcessData } from '../lifetime/alchemist';
import { ColonySubProcess, ColonySubProcessData } from './colony';

const TARGET_COMPOUND_AMOUNT = 10_000;
const MIN_REACTION_AMOUNT = 1000;

// T1: base mineral + O (alkalide) or H (acid)
// T2: T1 + OH
// T3: T2 + X

// Compounds for each tier of boost action type
const BOOST_TYPE_COMPOUNDS: {
  [type: string]: [
    MineralCompoundConstant,
    MineralCompoundConstant,
    MineralCompoundConstant
  ];
} = {
  upgrade: [
    RESOURCE_CATALYZED_GHODIUM_ACID,
    RESOURCE_GHODIUM_ACID,
    RESOURCE_GHODIUM_HYDRIDE,
  ],
  heal: [
    RESOURCE_CATALYZED_LEMERGIUM_ALKALIDE,
    RESOURCE_LEMERGIUM_ALKALIDE,
    RESOURCE_LEMERGIUM_OXIDE,
  ],
  ranged_attack: [
    RESOURCE_CATALYZED_KEANIUM_ALKALIDE,
    RESOURCE_KEANIUM_ALKALIDE,
    RESOURCE_KEANIUM_OXIDE,
  ],
  tough: [
    RESOURCE_CATALYZED_GHODIUM_ALKALIDE,
    RESOURCE_GHODIUM_ALKALIDE,
    RESOURCE_GHODIUM_OXIDE,
  ],
  move: [
    RESOURCE_CATALYZED_ZYNTHIUM_ALKALIDE,
    RESOURCE_ZYNTHIUM_ALKALIDE,
    RESOURCE_ZYNTHIUM_OXIDE,
  ],
  attack: [
    RESOURCE_CATALYZED_UTRIUM_ACID,
    RESOURCE_UTRIUM_ACID,
    RESOURCE_UTRIUM_HYDRIDE,
  ],
};

const T2_COMPOUND = RESOURCE_HYDROXIDE;
const T3_COMPOUND = RESOURCE_CATALYST;

const compoundsToStock: MineralCompoundConstant[] = [
  ..._.flatten(Object.values(BOOST_TYPE_COMPOUNDS)),
  T2_COMPOUND,
  RESOURCE_GHODIUM,
  RESOURCE_ZYNTHIUM_KEANITE,
  RESOURCE_UTRIUM_LEMERGITE,
];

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

    // TODO: Stock an output lab(s) with boost material from current boost request, if any
    // Somehow need to mark that lab as in use so it's not used as an output lab
    // Only allow max of half the output labs to be used for boosting, rounded up so 1 and only can be used at rcl 6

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

    if (
      !this.data.alchemists.length &&
      this.colony?.alchemy.getCurrentReaction()
      // TODO: Also check for boost requests once they're added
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
    const terminal = this.colony!.room.terminal!;

    const allAlchemyStores = combineStores(terminal, ...this.colony!.labs);

    for (const compound of compoundsToStock) {
      const amountNeeded =
        TARGET_COMPOUND_AMOUNT - (allAlchemyStores[compound] || 0);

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
  }
}
