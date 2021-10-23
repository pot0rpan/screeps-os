import { config } from 'config';
import { BuildingPlans } from 'classes/RoomPlanner';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';
import { LifetimeBuilderProcessData } from '../lifetime/builder';
import { packPos } from 'utils/packrat';

export interface ConstructionManagementProcessData
  extends ColonySubProcessData {
  /** Names of builder creeps */
  builders: string[];

  /** Packed tower IDs */
  towers: string[];

  /** Name of a creep we have in the spawn queue */
  nextName?: string;
}

/** Handles base planning, construction, and repairs */
export class ConstructionManagementProcess extends ColonySubProcess {
  type: ProcessType = 'CONSTRUCTION_MGMT';
  data: ConstructionManagementProcessData | undefined;

  private MAX_CONSTRUCTION_SITES = config.MAX_CONSTRUCTION_SITES;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.data ||
      !this.room()
    ) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.builders = this.data.builders.filter(name => Game.creeps[name]);

    // Spawn builders if needed
    if (this.shouldSpawnBuilder()) {
      const creepName = this.spawnCreep(
        this.name,
        'builder',
        'builder',
        config.priority.BUILDER - this.data.builders.length,
        this.name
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
      this.suspend = config.ticks.CONSTRUCTION_MGMT;
    }

    // Plan rooms
    this.colony.roomPlanner.run();

    // Visualize plans if flag set
    if (
      _.find(
        Game.flags,
        flag =>
          flag.color === COLOR_GREY &&
          flag.pos.roomName === this.colony!.roomName
      )
    ) {
      this.visualizePlans(this.colony.roomPlanner.plans ?? {});
      this.suspend = false;
    }

    // Place construction sites
    this.placeConstructionSites();
  }

  private shouldSpawnBuilder(): boolean {
    const rcl = this.room()?.controller?.level ?? 0;
    if (rcl < 2) return false;

    return (
      Math.min(2, this.room()!.findConstructionSites().length) -
        this.data!.builders.length >
      0
    );
  }

  private placeConstructionSites(): void {
    const plans = this.colony!.roomPlanner.plans;
    const plansRcl = this.colony!.roomPlanner.plansRcl;
    const room = Game.rooms[this.colony!.roomName];
    const terrain = new Room.Terrain(this.colony!.roomName);

    if (!plans || !plansRcl) return;

    let numSitesTotal = this.colony!.constructionSites.length;

    if (numSitesTotal >= this.MAX_CONSTRUCTION_SITES) return;

    for (const structureType in plans) {
      switch (true) {
        case structureType === STRUCTURE_CONTAINER && this.colony!.rcl < 2:
        case structureType === STRUCTURE_TOWER && this.colony!.rcl < 3:
        case structureType === STRUCTURE_ROAD && this.colony!.rcl < 3:
        case structureType === STRUCTURE_STORAGE && this.colony!.rcl < 4:
        case structureType === STRUCTURE_LINK && this.colony!.rcl < 5:
        case structureType === STRUCTURE_EXTRACTOR && this.colony!.rcl < 6:
        case structureType === STRUCTURE_TERMINAL && this.colony!.rcl < 6:
        case structureType === STRUCTURE_LAB && this.colony!.rcl < 6:
        case structureType === STRUCTURE_RAMPART && this.colony!.rcl < 6:
        case structureType === STRUCTURE_OBSERVER && this.colony!.rcl < 8:
          continue;
      }

      let numOfType = 0;

      const maxAtThisRcl =
        CONTROLLER_STRUCTURES[structureType as BuildableStructureConstant][
          this.colony!.rcl
        ];

      for (const pos of plans[structureType as BuildableStructureConstant]!) {
        if (numSitesTotal >= this.MAX_CONSTRUCTION_SITES) return;
        if (numOfType >= maxAtThisRcl) break;

        // Make sure we're above RCL if this plan has entry in plansRcl
        const plansRclKey = structureType + '_' + packPos(pos);
        if (plansRcl[plansRclKey] && this.colony!.rcl < plansRcl[plansRclKey]) {
          continue;
        }

        if (
          structureType !== STRUCTURE_EXTRACTOR &&
          structureType !== STRUCTURE_ROAD && // Routes already avoid walls, but bunker roads should not
          terrain.get(pos.x, pos.y) === TERRAIN_MASK_WALL
        ) {
          continue;
        }

        // Check existing structures at location, destroy if wrong type
        // If right type, plan is already constructed
        if (
          room
            .lookForAt(LOOK_STRUCTURES, pos)
            .find(struct => struct.structureType === structureType)
        ) {
          numOfType++;
          continue;
        }

        // Can only have 1 construction site per spot
        if (room.lookForAt(LOOK_CONSTRUCTION_SITES, pos).length) {
          numOfType++;
          continue;
        }

        const res = room.createConstructionSite(
          pos,
          structureType as BuildableStructureConstant
        );

        if (res === ERR_FULL) return; // Must have 100 across all rooms
        if (res === ERR_RCL_NOT_ENOUGH) break; // Shouldn't happen
        if (res === OK) {
          numOfType++;
          numSitesTotal++;
        }
      }
    }
  }

  private visualizePlans(plans: BuildingPlans): void {
    const visual = new RoomVisual(this.colony!.roomName);

    for (const structureType in plans) {
      for (const pos of plans[structureType as BuildableStructureConstant] ??
        []) {
        visual.structure(
          pos.x,
          pos.y,
          structureType as BuildableStructureConstant
        );
      }
    }
  }
}
