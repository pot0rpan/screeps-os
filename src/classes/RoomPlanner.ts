import { generateBunkerPlans } from 'stamps/bunker';
import { packPosList, unpackCoordAsPos, unpackPosList } from 'utils/packrat';
import { Colony } from './Colony';

export type BuildingPlans = {
  /** RoomPosition list for each structure type */
  [key in BuildableStructureConstant]?: RoomPosition[];
};

export type BuildingPlansPacked = {
  /** Packed pos list for each structure type */
  [key in BuildableStructureConstant]?: string;
};

export class RoomPlanner {
  colony: Colony;
  bunkerCenter?: RoomPosition;
  plans?: BuildingPlans;

  constructor(colony: Colony) {
    this.colony = colony;
  }

  public run(): void {
    if (!this.bunkerCenter) {
      this.populateBunkerCenter();

      // May need to wait a few ticks for a spawn or spawn construction site to appear
      if (!this.bunkerCenter) return;
    }

    // Read plans from memory or generate if no plans in memory
    if (!this.plans) {
      this.plan();
    }
  }

  private populateBunkerCenter(): void {
    const packedCenter = Memory.POS.colonies[this.colony.roomName].bunkerCenter;

    if (packedCenter) {
      this.bunkerCenter = unpackCoordAsPos(packedCenter, this.colony.roomName);
    } else {
      let spawnPos: RoomPosition | undefined = this.colony.spawns[0]?.pos;

      if (!spawnPos) {
        spawnPos = this.colony.constructionSites.find(
          site => site.structureType === STRUCTURE_SPAWN
        )?.pos;
      }

      if (spawnPos) {
        this.bunkerCenter = new RoomPosition(
          spawnPos.x - 1,
          spawnPos.y + 1,
          this.colony.roomName
        );
      }
    }
  }

  private plan(): void {
    // Set order for priority structures, others will fall at the end
    this.plans = {
      [STRUCTURE_SPAWN]: [],
      [STRUCTURE_EXTENSION]: [],
      [STRUCTURE_TOWER]: [],
      [STRUCTURE_STORAGE]: [],
      [STRUCTURE_TERMINAL]: [],
      [STRUCTURE_LINK]: [],
      [STRUCTURE_CONTAINER]: [],
      [STRUCTURE_EXTRACTOR]: [],
      [STRUCTURE_LAB]: [],
      [STRUCTURE_NUKER]: [],
      [STRUCTURE_OBSERVER]: [],
      [STRUCTURE_ROAD]: [],
      [STRUCTURE_RAMPART]: [],
    };

    const memoryPlans = Memory.POS.colonies[this.colony.roomName].plans;

    if (Object.keys(memoryPlans).length) {
      for (const structureType in memoryPlans) {
        const packedPosList =
          memoryPlans[structureType as BuildableStructureConstant];

        if (packedPosList) {
          this.plans[structureType as BuildableStructureConstant] =
            unpackPosList(packedPosList);
        }
      }
    } else {
      // Plan
      this.planBunker();

      // Save to memory
      Memory.POS.colonies[this.colony.roomName].plans = {};

      for (const structureType in this.plans) {
        const plans = this.plans[structureType as BuildableStructureConstant];
        if (plans?.length) {
          Memory.POS.colonies[this.colony.roomName].plans[
            structureType as BuildableStructureConstant
          ] = packPosList(plans);
        }
      }
    }
  }

  private planBunker(): void {
    this.plans = Object.assign(
      this.plans,
      generateBunkerPlans(this.bunkerCenter!)
    );
  }
}
