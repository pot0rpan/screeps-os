import {
  BUDGET_PRIORITY_HIGH,
  BUDGET_PRIORITY_LOW,
  BUDGET_PRIORITY_NONE,
  BUDGET_PRIORITY_NORMAL,
} from 'classes/Budget';
import { config } from 'config';
import { isSim } from 'utils';
import { creepsNeeded } from 'utils/calculations/bodyParts';
import {
  getMaxDamage,
  getMaxHeal,
  getMaxRepair,
  getMaxTowerDamage,
  getMaxTowerHeal,
} from 'utils/combat';
import { shouldRepair } from 'utils/structure';
import { ProcessType } from '..';
import { LifetimeAssassinProcessData } from '../lifetime/assassin';
import { LifetimeDefenderProcessData } from '../lifetime/defender';
import { LifetimeMasonProcessData } from '../lifetime/mason';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface RoomMemory {
    defcon?: { level: DefconLevel; lastTick: number };
  }

  interface CreepMemory {
    _repairAll?: number;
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
  type: ProcessType = 'DEFENSE_MGMT';

  private DELAY_TICKS_VISIBLE = 10;
  private DELAY_TICKS_INVISIBLE = 300;

  run() {
    const colony = this.colony;
    if (!colony) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.masons = this.data.masons.filter(name => Game.creeps[name]);
    this.data.defenders = this.data.defenders.filter(name => Game.creeps[name]);
    this.data.assassins = this.data.assassins.filter(name => Game.creeps[name]);

    // Only let 1 mason repair stuff other than ramparts
    this.delegateRampartRepairs();

    let totalDefconLevel = 0;

    for (const roomName of colony.outpostNames.concat(colony.room.name)) {
      totalDefconLevel += this.updateDefconLevel(roomName);

      this.handleRoom(roomName);
    }

    // Run towers if any hostiles in colony, we may need to e.g. heal transporters
    // Also run to kill scouts if we have construction sites
    if (totalDefconLevel > 0 || colony.constructionSites.length) {
      this.runTowers();
    }

    //? Fix bug of spawning mason on first tick of respawn???
    if (colony.rcl <= 1) {
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_NONE);
      return;
    }

    // Update energy priority
    if (colony.memory.abandon) {
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_NONE);
    } else if (
      this.getDefconLevel(colony.room) === DEFCON_RED ||
      (this.isManualSafemodeActive() && colony.ramparts.length)
    ) {
      // Main room under attack
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_HIGH);
    } else if (colony.rcl === 8) {
      // Controller is low priority at rcl 8, so use more for ramparts
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_NORMAL);
    } else if (
      colony.rcl >= 4 &&
      colony.allRooms.find(room =>
        room
          .find(FIND_STRUCTURES)
          .find(
            struct =>
              struct.structureType !== STRUCTURE_WALL && shouldRepair(struct)
          )
      )
    ) {
      // Low rcl but have some stuff to repair
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_LOW);
    } else {
      // Nothing to repair
      this.setBudgetPriority('DEFENSE', BUDGET_PRIORITY_NONE);
    }
  }

  private isManualSafemodeActive(): boolean {
    return !!(
      this.colony!.controller.safeMode &&
      this.colony!.controller.safeModeCooldown
    );
  }

  private delegateRampartRepairs(): void {
    if (this.data.masons.length === 1) {
      Memory.creeps[this.data.masons[0]]._repairAll = 1;
    } else if (this.data.masons.length) {
      if (this.data.masons.find(name => Memory.creeps[name]._repairAll)) {
        return;
      }

      Memory.creeps[this.data.masons[0]]._repairAll = 1;
    }
  }

  private updateDefconLevel(roomName: string): number {
    const room = Game.rooms[roomName] as Room | undefined;

    // If no visibility, delay longer then remove
    // Defcon will be resumed below if still hostiles once visibility gained by scout or other
    if (!room) {
      const defcon = Memory.rooms[roomName].defcon;
      if (!defcon) return DEFCON_WHITE;
      if (Game.time - defcon.lastTick > this.DELAY_TICKS_INVISIBLE) {
        delete Memory.rooms[roomName].defcon;
      }
      return this.getDefconLevel(roomName);
    }

    let hostiles = room.findHostiles();
    const isColonyRoom = room.name === this.colony!.roomName;

    if (isColonyRoom) {
      if (room.controller?.safeMode) {
        room.memory.defcon = { level: DEFCON_WHITE, lastTick: Game.time };
        return room.memory.defcon.level;
      }

      // Don't get drained!
      hostiles = hostiles.filter(creep => !creep.pos.isNearEdge());
    }

    // Ignore Source Keeper in sim room, it's not realistic
    if (isSim()) {
      hostiles = hostiles.filter(creep => !creep.isSourceKeeper());
    }

    if (hostiles.length) {
      if (
        hostiles.find(
          creep =>
            !creep.isNpc() &&
            (isColonyRoom
              ? creep.isDangerous()
              : creep.isViolent() || creep.getActiveBodyparts(CLAIM)) // Ignore WORK parts in outposts
        )
      ) {
        // Actual hostiles, set red
        room.memory.defcon = { level: DEFCON_RED, lastTick: Game.time };
      } else if (hostiles.find(creep => creep.isDangerous())) {
        // Only invaders or violent creeps like looters, set yellow
        room.memory.defcon = { level: DEFCON_YELLOW, lastTick: Game.time };
      } else if (
        room.memory.defcon?.lastTick &&
        Game.time - room.memory.defcon.lastTick > this.DELAY_TICKS_VISIBLE
      ) {
        // False alarm, remove if enough time passed
        delete room.memory.defcon;
      }
    } else {
      if (
        room.memory.defcon?.lastTick &&
        Game.time - room.memory.defcon.lastTick > this.DELAY_TICKS_VISIBLE
      ) {
        delete room.memory.defcon;
      }
    }

    return room.memory.defcon?.level || 0;
  }

  private getDefconLevel(room: Room | string): DefconLevel {
    if (room instanceof Room) room = room.name;
    return Memory.rooms[room]?.defcon?.level ?? DEFCON_WHITE;
  }

  private handleRoom(roomName: string): void {
    const defconLevel = this.getDefconLevel(roomName);

    if (roomName === this.colony!.roomName) {
      this.handleMainRoom(roomName, defconLevel);
    } else {
      this.handleOutpostRoom(roomName, defconLevel);
    }
  }

  private handleMainRoom(roomName: string, defconLevel: DefconLevel): void {
    const room = Game.rooms[roomName];

    // Spawn masons to build up ramparts and do other repairs if we have the budget
    // Can be overridden later by higher defcon level needs
    if (
      defconLevel !== DEFCON_YELLOW && // Budget raises with defcon, it'll go back shortly if yellow
      this.repairRate() < this.getBudget('DEFENSE') &&
      this.colony!.rcl > 2 &&
      // If we don't have ramparts yet, we shouldn't need more than 1 mason
      (this.colony!.ramparts.length || !this.data.masons.length)
    ) {
      this.handleMasonSpawning(room, true, this.getBudget('DEFENSE'));
    } else {
      this.handleMasonSpawning(room, false);
    }

    // Handle WHITE
    if (defconLevel === DEFCON_WHITE) {
      this.handleDefenderSpawning(room, false);

      return;
    }

    // Handle YELLOW
    if (defconLevel === DEFCON_YELLOW) {
      // Spawn a single defender to kill Invader if we don't have towers yet
      this.handleDefenderSpawning(
        room,
        !this.data.defenders.length && !this.colony?.towers.length
      );
      return;
    }

    // Handle RED
    const defenders = this.inflateCreeps(this.data.defenders);
    const hostiles = room.findDangerousHostiles();

    if (!hostiles.length) {
      this.handleDefenderSpawning(room, false);
      return;
    }

    // Handle safemode activation if non-Invaders breached bunker,
    // or are at the controller and have CLAIM parts to attack it with
    const bunkerCenter = this.colony!.roomPlanner.bunkerCenter;
    const isControllerProtected =
      room
        .controller!.pos.findInRange(FIND_MY_STRUCTURES, 1)
        .filter(struct => struct.structureType === STRUCTURE_RAMPART).length ===
      room.controller!.pos.getAdjacentPositions().length;

    if (
      bunkerCenter &&
      hostiles.find(
        creep =>
          !creep.isInvader() &&
          (creep.pos.getRangeTo(bunkerCenter) <= 3 ||
            (creep.getActiveBodyparts(CLAIM) &&
              !isControllerProtected &&
              creep.pos.inRangeTo(room.controller!, 3)))
      )
    ) {
      const controller = room.controller;
      if (
        controller?.safeModeAvailable &&
        !controller.safeMode &&
        controller.activateSafeMode() === 0
      ) {
        Game.notify(room.name + ': Activated safe mode at tick ' + Game.time);
      }
    }

    // Spawn defenders if no safe mode
    if (room.controller?.safeMode) return;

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

    // Spawn extra masons if needed, stop spawning if we don't have ramparts yet
    // in that case we only want defenders
    if (this.colony!.ramparts.length) {
      const masons = this.inflateCreeps(this.data.masons);
      const maxRepair = getMaxRepair(masons);

      this.handleMasonSpawning(room, maxRepair < maxHostileDamage);
    } else {
      this.handleMasonSpawning(room, false);
    }
  }

  private handleOutpostRoom(roomName: string, defconLevel: DefconLevel): void {
    // Just abandon if RED (for now?)
    if (defconLevel === DEFCON_RED) {
      console.log('ABANDONING', roomName);

      this.colony!.removeOutpost(roomName);
      this.handleAssassinSpawning(roomName, false);
      return;
    }

    // Cancel requests to spawn assassins if no Invaders left
    if (defconLevel === DEFCON_WHITE) {
      this.handleAssassinSpawning(roomName, false);
      return;
    }

    // Spawn 1 assassin max for entire colony if this outpost has Invaders
    if (defconLevel === DEFCON_YELLOW) {
      this.handleAssassinSpawning(roomName, this.data.assassins.length < 1);
    }
  }

  private inflateCreeps(names: string[]): Creep[] {
    return names.map(name => Game.creeps[name]);
  }

  private runTowers(): void {
    const towers = this.colony!.towers.filter(
      tower => tower.store.getUsedCapacity(RESOURCE_ENERGY) >= 10
    );

    // Non scout hostiles first
    let hostiles = this.colony!.room.findHostiles(true);

    // Only target scouts if no other hostiles
    if (!hostiles.length) {
      hostiles = this.colony!.room.findHostiles(false);
    }

    if (hostiles.length) {
      const defenders = this.colony!.room.find(FIND_MY_CREEPS, {
        filter: creep => creep.isViolent(),
      });

      // Find a hostile we can actually damage and focus fire
      for (const creep of hostiles) {
        const healers = creep.pos
          .findInRange(hostiles, 3)
          .filter(c => !!c.getActiveBodyparts(HEAL));

        const totalHeal = getMaxHeal(healers, creep);
        const totalDamage =
          getMaxTowerDamage(towers, creep.pos) +
          getMaxDamage(defenders, creep.pos);

        if (totalDamage > totalHeal) {
          for (const tower of towers) {
            tower.attack(creep);
          }
          return;
        }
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
        heals = 0;
      }
    }
  }

  private handleMasonSpawning(
    room: Room,
    shouldSpawn: boolean,
    budget?: number
  ): void {
    const key = this.name + room.name + 'mason';

    if (!shouldSpawn) {
      delete this.data._spawning?.[key];
      return this.colony!.removeFromSpawnQueue(key);
    }

    let workPartsNeeded: number | undefined;

    const tier = this.colony!.rcl < 7 ? -1 : 0;

    if (budget !== undefined) {
      const targetCreepNum = creepsNeeded(
        'mason',
        this.room()!.energyCapacityAvailable,
        WORK,
        budget,
        tier
      );

      if (this.data.masons.length >= targetCreepNum) {
        delete this.data._spawning?.[key];
        return this.colony!.removeFromSpawnQueue(key);
      }

      workPartsNeeded = Math.max(budget - this.repairRate(), 0);
    }

    const creepName = this.spawnCreep(
      key,
      'N',
      'mason',
      config.priority.MASON - this.data.masons.length,
      this.name,
      workPartsNeeded === undefined
        ? undefined
        : { limit: [WORK, workPartsNeeded], tier }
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
      'D',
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

  private handleAssassinSpawning(roomName: string, shouldSpawn: boolean): void {
    const key = this.name + roomName + 'assassin';

    if (!shouldSpawn) {
      delete this.data._spawning?.[key];
      return this.colony!.removeFromSpawnQueue(key);
    }

    let limit: number | undefined = undefined;
    const hostiles = Game.rooms[roomName]?.findHostiles();
    if (hostiles) {
      // Set limit to above what we need to kill the invaders
      // since this doesn't take tough or leading move parts into account,
      // but it's good enough since Assassins retreat to heal if needed
      limit =
        Math.round(
          1.3 *
            Math.ceil(
              (getMaxDamage(hostiles) + getMaxHeal(hostiles)) / ATTACK_POWER
            )
        ) + 1;
    }

    const creepName = this.spawnCreep(
      key,
      'A',
      'assassin',
      config.priority.ASSASSIN - this.data.assassins.length,
      this.name,
      {
        tier: this.colony!.rcl < 3 ? -1 : 0,
        limit: limit ? [ATTACK, limit] : undefined,
      }
    );

    if (creepName) {
      this.data.assassins.push(creepName);
      this.kernel.spawnProcess<LifetimeAssassinProcessData>(
        'ASSASSIN',
        'lifetime-' + creepName,
        config.priority.ASSASSIN,
        {
          creep: creepName,
          colonyProcess: this.data.colonyProcess,
          roomName,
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
