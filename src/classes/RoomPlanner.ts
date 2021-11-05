import { generateBunkerPlans } from 'stamps/bunker';
import { getCutTiles, Rectangle } from 'utils/minCut';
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

/** 'min,max', both are optional but should have at least one, never just ',' */
type MinMaxString = string;

/** RCL overrides for specific plans */
export type BuildingPlansRcl = {
  /** structureType_packedPos: min,max */
  [key: string]: MinMaxString;
};

/** Parses 'min,max' string into object */
export function parsePlansRcl(minMax: string): { min?: number; max?: number } {
  const parts = minMax.split(',');
  return {
    min: parseInt(parts[0]) || undefined,
    max: parseInt(parts[1]) || undefined,
  };
}

/** Serializes min and max into string */
export function serializePlansRcl(min?: number, max?: number): string {
  return (min ?? '') + ',' + (max ?? '');
}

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

  /** For CLI usage mostly */
  public replan(): void {
    // Delete memory
    Memory.POS.colonies[this.colony.roomName].plans = {};
    Memory.POS.colonies[this.colony.roomName].plansRcl = {};
    delete Memory.POS.colonies[this.colony.roomName].bunkerCenter;

    // Delete cache
    delete this.plans;
    delete this.plansRcl;
    delete this.bunkerCenter;

    // Replan everything
    this.run();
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
      [STRUCTURE_WALL]: [],
    };
    this.plansRcl = {};

    const memoryPlans = Memory.POS.colonies[this.colony.roomName].plans;

    // If we have plans in memory, read it into cache unpacked
    if (memoryPlans && Object.keys(memoryPlans).length) {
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
      this.planWallsRamparts();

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

    // Delay bunker ramparts until later
    this.plans.rampart!.forEach(pos => {
      this.plansRcl![STRUCTURE_RAMPART + '_' + packPos(pos)] =
        serializePlansRcl(6);
    });
  }

  private planControllerProtection(): void {
    this.plans![STRUCTURE_RAMPART]!.push(
      ...this.colony.room.controller!.pos.getAdjacentPositions()
    );
  }

  private planMainRoomRoutes(): void {
    const bunkerCenter = this.bunkerCenter!;
    const controller = this.colony.room.controller!;
    const sources = this.colony.room.find(FIND_SOURCES);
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
              // If not already marked unwalkable, make it swamp cost
              if (cm.get(pos.x, pos.y) !== 0xff) {
                cm.set(pos.x, pos.y, 10);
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

      this.planContainerPos(target, ret.path);

      if (target instanceof Mineral) {
        this.plans!.extractor!.push(target.pos);
        this.addRoadsToPlans(ret.path.slice(0, -1), 6);
      } else {
        this.planLinkPos(target, ret.path);
        this.addRoadsToPlans(ret.path.slice(0, -1));
      }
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
          this.plansRcl![STRUCTURE_ROAD + '_' + packPos(pos)] =
            serializePlansRcl(minRcl);
        }
      }
    }
  }

  /** Add container plan at last position of path to target,
   *  or second to last if controller
   */
  private planContainerPos(
    target: StructureController | Source | Mineral,
    path: RoomPosition[]
  ): void {
    this.plans!.container!.push(
      path[path.length - (target instanceof StructureController ? 2 : 1)]
    );

    // Delay mineral container until we can build extractor
    if (target instanceof Mineral) {
      this.plansRcl![
        STRUCTURE_CONTAINER + '_' + packPos(path[path.length - 1])
      ] = serializePlansRcl(6);
    }
  }

  /** Add link plan adjacent to last position of path to target,
   *  or on last pos if controller
   */
  private planLinkPos(
    target: StructureController | Source,
    path: RoomPosition[]
  ): void {
    console.log(target instanceof StructureController);

    if (target instanceof StructureController) {
      this.plans!.link!.push(path[path.length - 1]);
      return;
    }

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

  private planWallsRamparts(): void {
    // Rectangle Array, the Rectangles will be protected by the returned tiles
    const rectArray: Rectangle[] = [];
    const padding = 3;

    // Protect bunker
    const center = this.bunkerCenter!;
    let x1 = Math.max(center.x - 6 - padding, 0);
    let y1 = Math.max(center.y - 6 - padding, 0);
    let x2 = Math.min(center.x + 6 + padding, 49);
    let y2 = Math.min(center.y + 6 + padding, 49);
    rectArray.push({ x1, y1, x2, y2 });

    // // Protect controller
    // const controller = this.colony.room.controller!;
    // x1 = Math.max(controller.pos.x - 1, 0);
    // y1 = Math.max(controller.pos.y - 1, 0);
    // x2 = Math.min(controller.pos.x + 1, 49);
    // y2 = Math.min(controller.pos.y + 1, 49);
    // rectArray.push({ x1, y1, x2, y2 });

    // Get Min cut
    // Positions is an array where to build walls/ramparts
    const positions = getCutTiles(
      this.colony.roomName,
      rectArray,
      true,
      2,
      false
    );

    // Add plans
    positions.forEach(pos => {
      // // Choose which to make ramparts
      // let type: STRUCTURE_RAMPART | STRUCTURE_WALL = STRUCTURE_WALL;

      // if (
      //   this.plans!.road!.find(road => road.isNearTo(pos.x, pos.y)) ||
      //   [...this.colony.sources, this.colony.room.controller!].find(source =>
      //     source.pos.inRangeTo(pos.x, pos.y, 2)
      //   )
      // ) {
      //   type = STRUCTURE_RAMPART;
      // }

      // Skip duplicate controller protection
      if (this.colony.room.controller!.pos.isNearTo(pos.x, pos.y)) {
        return;
      }

      const rampartPos = new RoomPosition(pos.x, pos.y, this.colony.roomName);

      // Add rampart to plans
      this.plans![STRUCTURE_RAMPART]!.push(rampartPos);

      // Add min and max rcl for the rampart since we switch to bunker ramparts later
      this.plansRcl![STRUCTURE_RAMPART + '_' + packPos(rampartPos)];
    });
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
