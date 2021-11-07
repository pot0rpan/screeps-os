import {
  BUDGET_PRIORITY_HIGH,
  BUDGET_PRIORITY_LOW,
  BUDGET_PRIORITY_NONE,
} from 'classes/Budget';
import { config } from 'config';
import { isSim } from 'utils';
import {
  getMaxDamage,
  getMaxHeal,
  getMaxRepair,
  getMaxTowerDamage,
  getMaxTowerHeal,
} from 'utils/combat';
import { ProcessType } from '..';
import { LifetimeDefenderProcessData } from '../lifetime/defender';
import { LifetimeMasonProcessData } from '../lifetime/mason';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface RoomMemory {
    defcon?: { level: DefconLevel; lastTick: number };
  }
}

type DefconLevel =
  | typeof DEFCON_WHITE
  | typeof DEFCON_YELLOW
  | typeof DEFCON_RED;

export const DEFCON_WHITE = 0;
export const DEFCON_YELLOW = 1;
export const DEFCON_RED = 2;

export interface ColonyDefenseProcessData extends ColonySubProcessData {
  /** Names of mason creeps - which fortify ramparts in main room */
  masons: string[];

  /** Names of defender creeps - which defend main room */
  defenders: string[];

  /** Names of assassin creeps - which kill Invaders in outposts */
  assassins: string[];
}

export class ColonyDefenseProcess extends ColonySubProcess<ColonyDefenseProcessData> {
  private DELAY_TICKS = 10;
  type: ProcessType = 'DEFENSE_MGMT';

  run() {
    const colony = this.colony;
    if (!colony) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.masons = this.data.masons.filter(name => Game.creeps[name]);
    this.data.defenders = this.data.defenders.filter(name => Game.creeps[name]);
    // this.data.assassins = this.data.assassins.filter(name => Game.creeps[name]);

    let totalDefconLevel = 0;

    for (const room of colony.outposts.concat(colony.room)) {
      totalDefconLevel += this.updateDefconLevel(room);
      this.handleRoom(room);
    }

    // Update energy priority
    if (this.getDefconLevel(colony.room) === DEFCON_RED) {
      // High if main room under attack
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_HIGH);
    } else if (
      (colony.rcl >= 4 && colony.ramparts.length) ||
      totalDefconLevel > 0
    ) {
      // Low if we have ramparts to repair or any Invaders to kill
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_LOW);
    } else {
      // None if no ramparts to repair and no defense needed
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_NONE);
    }
  }

  private updateDefconLevel(room: Room): number {
    // Ignore Source Keeper in sim room, it's not realistic
    const hostiles = isSim()
      ? room.findDangerousHostiles().filter(creep => !creep.isSourceKeeper())
      : room.findDangerousHostiles();

    if (hostiles.length) {
      if (!hostiles.filter(creep => !creep.isInvader()).length) {
        // Only invaders, set yellow
        room.memory.defcon = { level: DEFCON_YELLOW, lastTick: Game.time };
      } else {
        // Actual hostiles, set red
        room.memory.defcon = { level: DEFCON_RED, lastTick: Game.time };
      }
    } else {
      if (
        room.memory.defcon?.lastTick &&
        Game.time - room.memory.defcon.lastTick > this.DELAY_TICKS
      ) {
        delete room.memory.defcon;
      }
    }

    return room.memory.defcon?.level || 0;
  }

  private getDefconLevel(room: Room): DefconLevel {
    return room.memory.defcon?.level ?? DEFCON_WHITE;
  }

  private handleRoom(room: Room): void {
    const defconLevel = this.getDefconLevel(room);

    if (room.name === this.colony!.roomName) {
      this.handleMainRoom(room, defconLevel);
    } else {
      this.handleOutpostRoom(room, defconLevel);
    }
  }

  private handleMainRoom(room: Room, defconLevel: DefconLevel): void {
    const rampartsBuilt =
      this.colony?.storage instanceof StructureStorage &&
      !!this.colony.ramparts.length;

    // Spawn masons to build up ramparts if we have the budget
    // Can be overridden later by higher defcon level needs
    this.handleMasonSpawning(
      room,
      rampartsBuilt &&
        this.repairRate() < this.getBudget('DEFENSE', this.data.masons)
    );

    // Handle WHITE
    if (defconLevel === DEFCON_WHITE) {
      this.handleDefenderSpawning(room, false);

      return;
    }

    // Always run towers if any hostiles
    if (defconLevel >= DEFCON_YELLOW) {
      this.runTowers();
    }

    // Handle YELLOW
    if (defconLevel === DEFCON_YELLOW) {
      // Spawn a single defender to kill Invader
      this.handleDefenderSpawning(room, !this.data.defenders.length);
      return;
    }

    // Handle RED
    const defenders = this.inflateCreeps(this.data.defenders);
    const hostiles = room.findDangerousHostiles();

    if (!hostiles.length) {
      this.handleDefenderSpawning(room, false);
      return;
    }

    // Spawn defenders
    const maxHostileHeal = getMaxHeal(hostiles);
    const maxHostileDamage = getMaxDamage(hostiles);
    const maxDamage = getMaxDamage(defenders);
    const maxTowerDamage = getMaxTowerDamage(
      this.colony!.towers,
      this.colony!.roomPlanner.bunkerCenter!.findClosestByRange(hostiles)!.pos
    );

    // Spawn defender if needed
    this.handleDefenderSpawning(
      room,
      maxDamage + maxTowerDamage < maxHostileHeal + maxHostileDamage
    );

    // Spawn mason if needed
    if (rampartsBuilt) {
      const masons = this.inflateCreeps(this.data.masons);
      const maxHostileDamage = getMaxDamage(hostiles);
      const maxRepair = getMaxRepair(masons);

      this.handleMasonSpawning(room, maxRepair < maxHostileDamage);
    } else {
      this.handleMasonSpawning(room, false);
    }
  }

  private handleOutpostRoom(room: Room, defconLevel: DefconLevel): void {
    if (defconLevel === DEFCON_WHITE) {
      // TODO: Cancel requests to spawn assassins
    }

    // Handle YELLOW
    if (defconLevel === DEFCON_YELLOW) {
      // TODO: Spawn a single assassin
      return;
    }

    // Just abandon if RED
  }

  private inflateCreeps(names: string[]): Creep[] {
    return names.map(name => Game.creeps[name]);
  }

  private runTowers(): void {
    const towers = this.colony!.towers.filter(
      tower => tower.store.getUsedCapacity(RESOURCE_ENERGY) > 10
    );
    const hostiles = this.colony!.room.findDangerousHostiles();

    if (!hostiles.length) return; // Probably waiting for delay after no hostiles left

    const defenders = this.colony!.room.find(FIND_MY_CREEPS, {
      filter: creep => creep.isViolent(),
    });

    // Find a hostile we can actually damage and focus fire
    for (const creep of hostiles) {
      const healers = creep.pos
        .findInRange(hostiles, 3)
        .filter(c => !!c.getActiveBodyparts(HEAL));

      const totalHeal = getMaxHeal(healers, creep);
      let totalDamage =
        getMaxTowerDamage(towers, creep.pos) +
        getMaxDamage(defenders, creep.pos);

      if (totalDamage > totalHeal) {
        for (const tower of towers) {
          tower.attack(creep);
        }
        return;
      }
    }

    // If no hostiles worth attacking, heal friendlies
    const injuredCreeps = this.colony!.room.find(FIND_MY_CREEPS, {
      filter: creep => creep.hits < creep.hitsMax,
    }).sort((a, b) => a.hits - b.hits);

    let creep = injuredCreeps.shift();
    let heals = 0;

    for (const tower of towers) {
      if (!creep) break;

      tower.heal(creep);
      heals += getMaxTowerHeal([tower], creep.pos);

      if (creep.hits + heals >= creep.hitsMax) {
        creep = injuredCreeps.shift();
      }
    }
  }

  private handleMasonSpawning(room: Room, shouldSpawn: boolean): void {
    const key = this.name + room.name + 'mason';

    if (!shouldSpawn) {
      delete this.data._spawning?.[key];
      return this.colony!.removeFromSpawnQueue(key);
    }

    const creepName = this.spawnCreep(
      key,
      'mason',
      'mason',
      config.priority.MASON - this.data.masons.length,
      this.name
    );

    if (creepName) {
      this.data.masons.push(creepName);
      this.kernel.spawnProcess<LifetimeMasonProcessData>(
        'MASON',
        'lifetime-' + creepName,
        config.priority.MASON,
        {
          creep: creepName,
          colonyProcess: this.data.colonyProcess,
        },
        this.name
      );
    }
  }

  private handleDefenderSpawning(room: Room, shouldSpawn: boolean): void {
    const key = this.name + room.name + 'defender';

    if (!shouldSpawn) {
      delete this.data._spawning?.[key];
      return this.colony!.removeFromSpawnQueue(key);
    }

    const creepName = this.spawnCreep(
      key,
      'defender',
      'defender',
      config.priority.DEFENDER - this.data.defenders.length,
      this.name
    );

    if (creepName) {
      this.data.defenders.push(creepName);
      this.kernel.spawnProcess<LifetimeDefenderProcessData>(
        'DEFENDER',
        'lifetime-' + creepName,
        config.priority.DEFENDER,
        {
          creep: creepName,
          colonyProcess: this.data.colonyProcess,
        },
        this.name
      );
    }
  }

  /** Energy / tick our masons are spending on repairs */
  private repairRate(): number {
    return _.sum(this.data.masons, name =>
      Game.creeps[name].getActiveBodyparts(WORK)
    );
  }
}
