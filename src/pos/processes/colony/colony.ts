import {
  Colony,
  SpawnQueueItem,
  SPAWN_STATE_NOT_FOUND,
  SPAWN_STATE_SPAWNING,
} from 'classes/Colony';
import { Process } from 'pos/os/Process';
import { LifetimeProcessType, ProcessData, ProcessType } from '..';
import { EnergyManagementProcessData } from './energy';
import {
  BodyPartLimit,
  BodyTier,
  CreepBuilder,
  CreepType,
} from 'classes/CreepBuilder';
import { config } from 'config';
import { ColonyBudgetKey, ColonyBudgetPriority } from 'classes/Budget';
import { cacheInTick } from 'utils/cache';
import { carryPartsNeeded } from 'utils/calculations/transportation';
import { ColonyDefenseProcessData } from './defense';
import { OutpostsManagementProcessData } from './outposts';
import { LinkQueueProcessData } from './linkQueue';
import { MineralProcessData } from './mineral';
import { packId, packPos } from 'utils/packrat';
import { creepsNeeded } from 'utils/calculations/bodyParts';
import { AlchemyManagementProcessData } from './alchemy';
import { SquadsProcessData } from './squads';
import { getUniqueNameForTick } from 'utils/nameGenerator';
import { FlagCache } from 'classes/FlagCache';
import { BoostType, BOOST_TYPE_PART } from 'classes/Labs';

export interface ColonyProcessData extends ProcessData {
  roomName: string;
}

export class ColonyProcess extends Process<ColonyProcessData> {
  type: ProcessType = 'COLONY';
  colony: Colony = null!;

  private abandon(): void {
    this.kernel.data.empire.removeColony(this.data.roomName);
    this.complete = true;
  }

  run() {
    if (!Game.rooms[this.data.roomName]) {
      return this.abandon();
    }

    // Make sure the colony class exists
    if (!this.colony) {
      const colony = this.kernel.data.empire.getColony(this.data.roomName);

      if (!colony) return this.abandon();
      this.colony = colony;
    }

    // Update colony memory if we reached a new RCL
    if (
      this.colony.controller.level >
      Memory.POS.colonies[this.data.roomName].rcls.length
    ) {
      Memory.POS.colonies[this.data.roomName].rcls.push(Game.time);
    }

    // Spawn other processes
    this.kernel.spawnProcessIfNotExists(
      'SPAWN_QUEUE',
      'SPAWN_QUEUE-' + this.name,
      config.priority.SPAWN_QUEUE,
      {
        colonyProcess: this.name,
      }
    );

    this.kernel.spawnProcessIfNotExists<EnergyManagementProcessData>(
      'ENERGY_MGMT',
      this.name + '-ENERGY_MGMT',
      config.priority.ENERGY_MGMT,
      { colonyProcess: this.name, fillers: [], operators: [] }
    );

    this.kernel.spawnProcessIfNotExists<ColonyDefenseProcessData>(
      'DEFENSE_MGMT',
      this.name + '-DEFENSE',
      config.priority.DEFENSE_MGMT,
      { colonyProcess: this.name, defenders: [], assassins: [], masons: [] }
    );

    if (config.USE_OUTPOSTS) {
      this.kernel.spawnProcessIfNotExists<OutpostsManagementProcessData>(
        'OUTPOSTS_MGMT',
        this.name + '-OUTPOSTS_MGMT',
        config.priority.OUTPOSTS_MGMT,
        { colonyProcess: this.name, scouts: [] }
      );
    }

    if (this.colony!.centerLink?.isActive()) {
      this.kernel.spawnProcessIfNotExists<LinkQueueProcessData>(
        'LINK_QUEUE',
        this.name + '-LINK_QUEUE',
        config.priority.LINK_QUEUE,
        { colonyProcess: this.name }
      );
    }

    if (this.colony.extractor && this.colony.mineral) {
      this.kernel.spawnProcessIfNotExists<MineralProcessData>(
        'MINERAL',
        this.name + '-MINERAL',
        config.priority.MINERAL,
        {
          colonyProcess: this.name,
          extractor: packId(this.colony.extractor.id),
          mineral: packId(this.colony.mineral.id),
          mineralPos: packPos(this.colony.mineral.pos),
          harvesters: [],
          transporters: [],
        }
      );
    }

    if (
      this.colony.terminal instanceof StructureTerminal &&
      this.colony.terminal.isActive() &&
      this.colony.labs.length >= 3
    ) {
      this.kernel.spawnProcessIfNotExists<AlchemyManagementProcessData>(
        'ALCHEMY',
        this.name + '-ALCHEMY',
        config.priority.ALCHEMY,
        { alchemists: [], colonyProcess: this.name }
      );
    }

    this.kernel.spawnProcessIfNotExists<SquadsProcessData>(
      'SQUADS',
      this.name + '-SQUADS',
      config.priority.SQUADS,
      {
        colonyProcess: this.name,
      }
    );

    this.visuals();
  }

  visuals(): void {
    if (!FlagCache.getByType('VISUALIZE_COLONY', this.colony.roomName).length) {
      return;
    }

    const visual = new RoomVisual(this.colony.roomName);
    let x = 20;
    let y = 1.8;

    // Census
    const census = this.colony.census.get();
    let total = 0;
    for (const type in census) {
      // Skip 0
      if (!census[type as LifetimeProcessType]!.length) continue;

      visual.text(
        type + ': ' + census[type as LifetimeProcessType]!.length,
        x,
        y,
        { color: '#bbb', font: 0.5 }
      );
      y += 0.7;
      total += census[type as LifetimeProcessType]!.length;
    }
    visual.text('Creeps: ' + total, x, 1);

    // Tick
    visual.text('' + Game.time, 48, 1, { align: 'right', color: '#44ff88' });

    // DEFCON level
    const defconLevel = Memory.rooms[this.colony.roomName].defcon?.level || 0;
    visual.text('DEFCON Level: ' + defconLevel, 48, 2, { align: 'right' });

    // Budgets
    x = 28;
    y = 1.8;

    visual.text(
      'Budget: ' +
        this.colony.budget.getAdjustedTotalEnergy() +
        ' (' +
        this.colony.budget.getTotalEnergy() +
        ')',
      x,
      1
    );

    visual.text(
      'SPAWNING = ' + this.colony.budget.energyUsedSpawning().toFixed(1),
      x,
      y,
      { color: '#bbb', font: 0.5 }
    );

    const priorities = this.colony.budget.getBudgetPriorities();
    const budgets = this.colony.budget.getBudgets();

    for (const key in budgets) {
      y += 0.7;
      visual.text(
        key +
          ': ' +
          priorities[key as ColonyBudgetKey] +
          ' = ' +
          budgets[key as ColonyBudgetKey].toFixed(1),
        x,
        y,
        { color: '#bbb', font: 0.5 }
      );
    }

    // Spawn Queue
    x = 36;
    y = 1.8;

    const spawnQueue = Memory.POS.colonies[
      this.colony.roomName
    ].spawnQueue.sort((a, b) => b.priority - a.priority);

    for (const req of spawnQueue) {
      visual.text(req.priority + ' - ' + req.name.substr(0, 20), x - 3, y, {
        color: '#bbb',
        font: 0.5,
        align: 'left',
      });
      y += 0.7;
    }
    visual.text('Spawn Queue: ' + spawnQueue.length, x, 1);
  }
}

export interface ColonySubProcessData extends ProcessData {
  /** Parent colony process name */
  colonyProcess: string;

  /** Map of creep names currently in spawn queue for this process */
  _spawning?: { [key: string]: string };
}

export abstract class ColonySubProcess<
  T extends ColonySubProcessData = ColonySubProcessData
> extends Process<T> {
  _colony?: Colony;

  get colony(): Colony | undefined {
    if (!this._colony) {
      this._colony = this.getColonyProcess()?.colony;
    }
    return this._colony;
  }

  getColonyProcess(): ColonyProcess | undefined {
    return this.kernel.getProcess(this.data.colonyProcess) as ColonyProcess;
  }

  room(): Room | undefined {
    const colony = this.colony;
    if (!colony) return;
    return Game.rooms[colony.roomName];
  }

  /** Returns creep name once spawning starts, otherwise false */
  public spawnCreep(
    key: string,
    baseName: string,
    type: CreepType,
    priority: number,
    suspendProc: string,
    opts: {
      limit?: BodyPartLimit;
      notify?: boolean;
      tier?: BodyTier;
      boostCompounds?: SpawnQueueItem['boostCompounds'];
    } = {}
  ): string | false {
    if (!this.colony) return false;

    const spawnState = this.colony.checkSpawnQueue(key);

    // If not queued, queue it
    if (spawnState === SPAWN_STATE_NOT_FOUND) {
      global.kernel.logger.debug(
        this,
        'adding',
        type,
        'to spawn queue, key:',
        key
      );

      const creepName = baseName + getUniqueNameForTick();

      this.colony.addToSpawnQueue(
        key,
        type,
        creepName,
        priority,
        suspendProc,
        opts
      );

      if (!this.data._spawning) this.data._spawning = {};
      this.data._spawning[key] = creepName;

      return false;
    }

    // Queued, check if waiting or spawning
    if (spawnState === SPAWN_STATE_SPAWNING) {
      const creepName = this.data._spawning?.[key];
      if (creepName) {
        global.kernel.logger.debug(
          this,
          creepName,
          'is spawning, ready to start lifetime process'
        );
        delete this.data._spawning![key];
        return creepName;
      }
    }

    // SPAWN_STATE_WAIT: in queue, not spawning yet
    return false;
  }

  /**
   * Returns _remaining_ CARRY parts needed to transport resources between 2 points.
   * Artificially returns 0 sometimes to avoid having a bunch of small creps.
   * Intended for use by Manager processes which need to spawn transport creeps
   *
   * Cached for tick, keyed by this process name
   */
  protected carryPartsNeeded(
    resourcePerTick: number,
    transporters: string[],
    from?: RoomPosition | _HasRoomPosition,
    to?: RoomPosition | _HasRoomPosition,
    opts: { carryRatio: 1 | 2 } = { carryRatio: 2 }
  ): number {
    return cacheInTick(this.name + '_carryPartsNeeded', () => {
      if (!from || !to) return 0;

      const partsNeeded = carryPartsNeeded(resourcePerTick, from, to, opts);

      const partsCurrent = _.sum(
        transporters,
        name => Game.creeps[name]?.getActiveBodyparts(CARRY) ?? 0
      );

      const targetCreepNum = creepsNeeded(
        'transporter',
        this.room()!.energyCapacityAvailable,
        CARRY,
        partsNeeded
      );

      // Let other smaller creeps die off first so we can spawn all but 1 full size
      if (transporters.length >= targetCreepNum) return 0;

      return Math.max(partsNeeded - partsCurrent, 0);
    });
  }

  protected setBudgetPriority(
    key: ColonyBudgetKey,
    priority: ColonyBudgetPriority
  ): void {
    this.colony?.budget.setBudgetPriority(key, priority);
  }

  /**
   * Get available budget for this process.
   * Intended for use by manager processes which actually have a budget
   */
  protected getBudget(key: ColonyBudgetKey) {
    return this.colony?.budget.getBudget(key) || 0;
  }

  protected getAvailableBoosts(
    creepType: CreepType,
    boostType: BoostType,
    partsNeeded?: number
  ): {
    tier: 1 | 3;
    compound: MineralCompoundConstant;
    parts: number;
  }[] {
    const boosts: {
      tier: 1 | 3;
      compound: MineralCompoundConstant;
      parts: number;
    }[] = [];

    const tiers = this.colony!.alchemy.getAvailableBoosts(boostType);

    for (const tierData of tiers) {
      const numParts = _.sum(
        CreepBuilder.build(
          creepType,
          this.colony!.room.energyCapacityAvailable,
          partsNeeded ? [BOOST_TYPE_PART[boostType], partsNeeded] : undefined,
          tierData.tier
        ).body,
        part => +(part === WORK)
      );

      if (numParts <= tierData.maxParts) {
        boosts.push({
          tier: tierData.tier,
          compound: tierData.compound,
          parts: numParts,
        });
      }
    }

    return boosts;
  }
}
