import { generateBunkerPlans } from 'stamps/bunker';
import {
  packCoord,
  packPos,
  packPosList,
  unpackCoordAsPos,
  unpackPosList,
} from 'utils/packrat';
import { Colony } from './Colony';

export type BuildingPlans = {
  /** RoomPosition list for each structure type */
  [key in BuildableStructureConstant]?: RoomPosition[];
};

export type BuildingPlansPacked = {
  /** Packed pos list for each structure type */
  [key in BuildableStructureConstant]?: string;
};

/** RCL overrides for specific plans */
export type BuildingPlansRcl = {
  /** structureType_packedPos: Min RCL */
  [key: string]: number;
};

export class RoomPlanner {
  colony: Colony;
  bunkerCenter?: RoomPosition;
  plans?: BuildingPlans;
  plansRcl?: BuildingPlansRcl;

  constructor(colony: Colony) {
    this.colony = colony;
    this.populateBunkerCenter();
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
        Memory.POS.colonies[this.colony.roomName].bunkerCenter = packCoord(
          this.bunkerCenter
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
    this.plansRcl = {};

    const memoryPlans = Memory.POS.colonies[this.colony.roomName].plans;

    // If we have plans in memory, read it into cache unpacked
    if (Object.keys(memoryPlans).length) {
      for (const structureType in memoryPlans) {
        const packedPosList =
          memoryPlans[structureType as BuildableStructureConstant];

        if (packedPosList) {
          this.plans[structureType as BuildableStructureConstant] =
            unpackPosList(packedPosList);
        }
      }
      // Simply copy this directly to cache
      this.plansRcl = Memory.POS.colonies[this.colony.roomName].plansRcl;
    } else {
      // Plan
      this.planBunker();
      this.planMainRoomRoutes();
      this.planControllerProtection();

      // Save to memory
      Memory.POS.colonies[this.colony.roomName].plans = {};
      Memory.POS.colonies[this.colony.roomName].plansRcl = this.plansRcl;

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

  private planControllerProtection(): void {
    this.plans![STRUCTURE_RAMPART]!.push(
      ...this.colony.room.controller!.pos.getAdjacentPositions()
    );
  }

  private planMainRoomRoutes(): void {
    const bunkerCenter = this.bunkerCenter!;
    const controller = this.colony.room.controller!;
    const sources = this.colony.sources;
    const mineral = this.colony.mineral;

    /** Sources and controller sorted by farthest first */
    const targets: (StructureController | Source | Mineral)[] = [
      controller,
      ...sources,
    ].sort(
      (a, b) => b.pos.getRangeTo(bunkerCenter) - a.pos.getRangeTo(bunkerCenter)
    );

    // Push mineral onto the end if available
    if (mineral) targets.push(mineral);

    /** Base center only pathable by spawning, so start above center spawn */
    const startPos = new RoomPosition(
      bunkerCenter.x + 1,
      bunkerCenter.y - 2,
      bunkerCenter.roomName
    );

    for (const target of targets) {
      const goal = { pos: target.pos, range: 1 };

      const ret = PathFinder.search(startPos, goal, {
        plainCost: 2,
        swampCost: 10,
        maxRooms: 1,
        roomCallback: _roomName => {
          const cm = this.getPlanCostMatrix();

          // Avoid getting too close to other targets
          for (const _target of targets) {
            if (target === _target) continue;
            for (const pos of _target.pos.getAdjacentPositions(2)) {
              // If not already marked unwalkable, make it half swamp cost
              if (cm.get(pos.x, pos.y) !== 0xff) {
                cm.set(pos.x, pos.y, 5);
              }
            }
          }

          return cm;
        },
      });

      // This should never really happen
      if (ret.incomplete || !ret.path.length) {
        global.kernel.logger.warn(
          this.colony.roomName,
          'RoomPlanner: no path found to',
          target
        );
      }

      const isMineralRoute = target instanceof Mineral;

      this.planContainerPos(target, ret.path);
      if (!isMineralRoute) {
        this.planLinkPos(target, ret.path);
      }
      this.addRoadsToPlans(ret.path, isMineralRoute ? 6 : undefined);
    }
  }

  private addRoadsToPlans(path: RoomPosition[], minRcl?: number): void {
    // Add road construction sites to plans,
    // ignoring first 2 positions to clear bunker center
    for (const pos of path.slice(2)) {
      // Don't place road on bunker center
      if (pos.x === this.bunkerCenter!.x && pos.y === this.bunkerCenter!.y)
        continue;

      if (!this.plans!.road!.find(plan => plan.isEqualTo(pos))) {
        this.plans!.road!.push(pos);

        if (minRcl) {
          this.plansRcl![STRUCTURE_ROAD + '_' + packPos(pos)] = minRcl;
        }
      }
    }
  }

  /** Add container plan at last position of path to target */
  private planContainerPos(
    target: StructureController | Source | Mineral,
    path: RoomPosition[]
  ): void {
    this.plans!.container!.push(path[path.length - 1]);

    // Delay mineral container until we can build extractor
    if (target instanceof Mineral) {
      this.plansRcl![
        STRUCTURE_CONTAINER + '_' + packPos(path[path.length - 1])
      ] = 6;
    }
  }

  /** Add link plan adjacent to last position of path to target */
  private planLinkPos(
    target: StructureController | Source,
    path: RoomPosition[]
  ): void {
    let adjacentPositions = path[path.length - 1].getAdjacentPositions();
    if (path.length > 1) {
      adjacentPositions = adjacentPositions.filter(
        pos => !pos.isEqualTo(path[path.length - 2])
      );
    }

    if (!adjacentPositions.length) {
      global.kernel.logger.warn(
        this.colony.roomName,
        'RoomPlanner: no spot for link at',
        target
      );
      return;
    }

    // Keep close to source so it's out of the way of other things
    this.plans!.link!.push(
      _.min(adjacentPositions, pos => pos.getLinearRangeTo(target))
    );
  }

  /** Adds road plans as cost of 1, all other non-walkable plans as 0xff */
  public getPlanCostMatrix(cm?: CostMatrix): CostMatrix {
    if (cm) {
      cm = cm.clone();
    } else {
      cm = new PathFinder.CostMatrix();
    }

    // Add road plans as lowest cost,
    // and other plans as blocking
    for (const structureType in this.plans) {
      if (
        structureType === STRUCTURE_RAMPART ||
        structureType === STRUCTURE_CONTAINER
      ) {
        continue;
      }

      const cost = structureType === STRUCTURE_ROAD ? 1 : 0xff;

      for (const pos of this.plans[
        structureType as BuildableStructureConstant
      ] ?? []) {
        cm.set(pos.x, pos.y, cost);
      }
    }

    return cm;
  }
}
