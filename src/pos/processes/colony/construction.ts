import { config } from 'config';
import {
  BuildingPlans,
  BuildingPlansRcl,
  parsePlansRcl,
} from 'classes/RoomPlanner';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeBuilderProcessData } from '../lifetime/builder';
import { packPos } from 'utils/packrat';
import {
  BUDGET_PRIORITY_HIGH,
  BUDGET_PRIORITY_NONE,
  ColonyBudgetPriority,
} from 'classes/Budget';
import { isSim } from 'utils';
import { shouldStillAbandon } from 'utils/calculations/expansion';
import { creepsNeeded } from 'utils/calculations/bodyParts';
import { FlagCache } from 'classes/FlagCache';
import {
  LifetimeGuardProcess,
  LifetimeGuardProcessData,
} from '../lifetime/guard';

export interface ConstructionManagementProcessData
  extends ColonySubProcessData {
  /** Names of builder creeps */
  builders: string[];

  /** Names of construction guard creeps */
  guards: string[];

  /** Packed tower IDs */
  towers: string[];
}

/** Handles base planning, construction, and repairs */
export class ConstructionManagementProcess extends ColonySubProcess<ConstructionManagementProcessData> {
  type: ProcessType = 'CONSTRUCTION_MGMT';

  private MAX_CONSTRUCTION_SITES = config.MAX_CONSTRUCTION_SITES;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.room()
    ) {
      this.complete = true;
      return;
    }

    // Plan rooms
    this.colony.roomPlanner.run();

    const shouldVisualize = FlagCache.getByType(
      'VISUALIZE_CONSTRUCTION',
      this.colony.roomName
    ).length;

    // Visualize plans if flag set
    if (shouldVisualize) {
      this.visualizePlans(
        this.colony.roomPlanner.plans || {},
        this.colony.roomPlanner.plansRcl || {}
      );
      this.suspend = false;
    }

    // Set budget priority
    let priority: ColonyBudgetPriority;

    if (
      !Memory.rooms[this.colony.roomName].defcon?.level &&
      this.colony.constructionSites.length
    ) {
      // High priority to build quickly
      priority = BUDGET_PRIORITY_HIGH;
    } else {
      priority = BUDGET_PRIORITY_NONE;
    }

    this.setBudgetPriority('CONSTRUCTION', priority);

    // Remove dead creeps
    this.data.builders = this.data.builders.filter(name => Game.creeps[name]);
    this.data.guards = this.data.guards.filter(name => Game.creeps[name]);

    this.handleGuardSpawning();

    const buildPartsRemaining = this.builderPartsNeeded();

    // Spawn builders if needed
    if (buildPartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'builder',
        'B',
        'builder',
        config.priority.BUILDER - this.data.builders.length,
        this.name,
        {
          limit: [WORK, buildPartsRemaining],
          tier:
            this.colony.rcl < config.constructionRcls[STRUCTURE_ROAD] ? -1 : 0,
        }
      );

      if (creepName) {
        this.data.builders.push(creepName);
        this.kernel.spawnProcess<LifetimeBuilderProcessData>(
          'BUILDER',
          'lifetime-' + creepName,
          config.priority.BUILDER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name);
      if (!shouldVisualize && !isSim()) {
        this.suspend = config.ticks.CONSTRUCTION_MGMT || false;
      }

      // Only place construction sites when not spawning a creep or under attack
      // If spawning, this runs every tick, if not it runs every N ticks
      // Placing can use up to 5 CPU so it's best to only let it run every N ticks
      if (!Memory.rooms[this.colony.roomName].defcon?.level) {
        this.placeConstructionSites();
      }
    }
  }

  private currentBuilderParts(): number {
    return _.sum(this.data.builders, name =>
      Game.creeps[name].getActiveBodyparts(WORK)
    );
  }

  private constructionPerTick(): number {
    // Parts * 5 energy per part when building
    return this.currentBuilderParts() * BUILD_POWER;
  }

  /** Remaining WORK parts to use full budget */
  private builderPartsNeeded(): number {
    const partsNeeded = Math.floor(
      this.getBudget('CONSTRUCTION') / BUILD_POWER
    );

    //? Removing for now, builders don't stick around long enough to matter if they're not ideal sizes
    //? So they should use full budget no matter how many creeps it ends up using
    // const targetCreepNum = creepsNeeded(
    //   'builder',
    //   this.room()!.energyCapacityAvailable,
    //   WORK,
    //   partsNeeded
    // );

    // if (this.data.builders.length >= targetCreepNum) return 0;

    return Math.max(partsNeeded - this.currentBuilderParts(), 0);
  }

  private handleGuardSpawning(): void {
    const constructionSite = LifetimeGuardProcess.findGuardSite(this.colony!);

    if (
      constructionSite &&
      this.data.builders.length &&
      !this.data.guards.length
    ) {
      const creepName = this.spawnCreep(
        this.name + 'guard',
        'G',
        'guard',
        config.priority.GUARD,
        this.name,
        { notify: false }
      );

      if (creepName) {
        this.data.guards.push(creepName);
        this.kernel.spawnProcess<LifetimeGuardProcessData>(
          'GUARD',
          'lifetime-' + creepName,
          config.priority.GUARD,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony!.removeFromSpawnQueue(this.name + 'guard');
    }
  }

  private placeConstructionSites(): void {
    const plans = this.colony!.roomPlanner.plans;
    const plansRcl = this.colony!.roomPlanner.plansRcl;

    if (!plans || !plansRcl) return;

    let numSitesTotal = this.colony!.constructionSites.length;

    if (numSitesTotal >= this.MAX_CONSTRUCTION_SITES) return;

    for (const structureType in plans) {
      switch (true) {
        case structureType === STRUCTURE_TOWER && this.colony!.rcl < 3:
        case structureType === STRUCTURE_CONTAINER && this.colony!.rcl < 3:
        case structureType === STRUCTURE_ROAD &&
          this.colony!.rcl < config.constructionRcls[STRUCTURE_ROAD]:
        case structureType === STRUCTURE_STORAGE && this.colony!.rcl < 4:
        case structureType === STRUCTURE_LINK && this.colony!.rcl < 5:
        case structureType === STRUCTURE_RAMPART &&
          this.colony!.rcl < config.constructionRcls[STRUCTURE_RAMPART]:
        case structureType === STRUCTURE_EXTRACTOR && this.colony!.rcl < 6:
        case structureType === STRUCTURE_TERMINAL && this.colony!.rcl < 6:
        case structureType === STRUCTURE_LAB && this.colony!.rcl < 6:
        case structureType === STRUCTURE_FACTORY /* && this.colony!.rcl < 7 */:
        case structureType === STRUCTURE_POWER_SPAWN && this.colony!.rcl < 8:
        case structureType === STRUCTURE_OBSERVER /* && this.colony!.rcl < 8 */:
        case structureType === STRUCTURE_NUKER /* && this.colony!.rcl < 8 */:
        case structureType === STRUCTURE_WALL:
          continue;
      }

      for (const pos of plans[structureType as BuildableStructureConstant]!) {
        if (numSitesTotal >= this.MAX_CONSTRUCTION_SITES) return;

        // Skip containers if link is already built
        if (
          structureType === STRUCTURE_CONTAINER &&
          pos.roomName === this.colony!.roomName &&
          pos
            .findInRange<StructureLink>(FIND_MY_STRUCTURES, 1)
            .find(struct => struct.structureType === STRUCTURE_LINK)
        ) {
          continue;
        }

        // Skip old plans from abandoned outposts, but don't remove them
        // That way it's already planned if we decide to use the outpost again
        if (
          pos.roomName !== this.colony!.roomName &&
          (shouldStillAbandon(pos.roomName) ||
            !Memory.POS.colonies[this.colony!.roomName].outposts.includes(
              pos.roomName
            ))
        )
          continue;

        // Make sure within RCL range if this plan has entry in plansRcl
        const plansRclKey = structureType + '_' + packPos(pos);
        if (plansRcl[plansRclKey]) {
          const { min, max } = parsePlansRcl(plansRcl[plansRclKey]);

          if (
            (min && this.colony!.rcl < min) ||
            (max && this.colony!.rcl > max)
          ) {
            continue;
          }
        }

        if (
          structureType !== STRUCTURE_EXTRACTOR &&
          new Room.Terrain(pos.roomName).get(pos.x, pos.y) === TERRAIN_MASK_WALL
        ) {
          continue;
        }

        const room = Game.rooms[pos.roomName] as Room | undefined;
        if (!room) continue;

        // Check existing structures at location, skip if already built
        if (
          room
            .lookForAt(LOOK_STRUCTURES, pos)
            .find(struct => struct.structureType === structureType)
        ) {
          continue;
        }

        // Can only have 1 construction site per spot
        if (room.lookForAt(LOOK_CONSTRUCTION_SITES, pos).length) {
          continue;
        }

        const res = room.createConstructionSite(
          pos,
          structureType as BuildableStructureConstant
        );

        if (res === ERR_FULL) return; // Must have 100 across all rooms
        if (res === ERR_RCL_NOT_ENOUGH) break;
        if (res === OK) {
          numSitesTotal++;

          // Make sure this proc doesn't get suspended
          // since next tick when site is visible we may need to spawn a builder or adjust budget
          this.suspend = false;
        }
      }
    }
  }

  private visualizePlans(
    plans: BuildingPlans,
    plansRcl: BuildingPlansRcl
  ): void {
    for (const structureType in plans) {
      for (const pos of plans[structureType as BuildableStructureConstant] ??
        []) {
        const visual = new RoomVisual(pos.roomName);

        visual.structure(
          pos.x,
          pos.y,
          structureType as BuildableStructureConstant
        );

        const plansRclKey = structureType + '_' + packPos(pos);
        if (plansRcl[plansRclKey]) {
          const { min } = parsePlansRcl(plansRcl[plansRclKey]);
          if (min) {
            visual.text('' + min, pos.x, pos.y + 0.125, { font: 0.4 });
          }
        }
      }
    }
  }
}
