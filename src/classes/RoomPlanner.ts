// import { generateBunkerPlans } from 'stamps/bunker';
import { plans } from 'stamps/bunker2';
import { generatePlans } from 'stamps/interpreter';
import {
  packCoord,
  packPos,
  packPosList,
  unpackCoordAsPos,
  unpackPosList,
} from 'utils/packrat';
import { Traveler } from 'utils/Traveler';
import { Colony } from './Colony';
import { RoomIntel, SourceProto } from './RoomIntel';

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
  const parts = minMax?.split(',');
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
    this.resetPlanCache();
    this.populateBunkerCenter();

    // Read plans from memory if available
    // Other things rely on checking the room cache for easy structure finding,
    // so this should be initialized as soon as possible
    const memoryPlans = Memory.POS.colonies[this.colony.roomName].plans;

    // If we have plans in memory, read it into cache unpacked
    if (memoryPlans && Object.keys(memoryPlans).length) {
      for (const structureType in memoryPlans) {
        const packedPosList =
          memoryPlans[structureType as BuildableStructureConstant];

        if (packedPosList) {
          this.plans![structureType as BuildableStructureConstant] =
            unpackPosList(packedPosList);
        }
      }
      // Simply copy this directly to cache
      this.plansRcl = Memory.POS.colonies[this.colony.roomName].plansRcl;
    }
  }

  public run(): void {
    if (!this.bunkerCenter) {
      this.populateBunkerCenter();

      // May need to wait a few ticks for a spawn or spawn construction site to appear
      if (!this.bunkerCenter) return;
    }

    // Read plans from memory or generate if no plans in memory
    // Assume if no spawn plans then there are no plans for anything
    if (!this.plans?.[STRUCTURE_SPAWN]?.length) {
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
          spawnPos.x,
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

    // Delete cache
    delete this.plans;
    delete this.plansRcl;

    // Replan everything
    this.run();
  }

  private resetPlanCache(): void {
    // Set order for priority structures, others will fall at the end
    this.plans = {
      [STRUCTURE_SPAWN]: [],
      [STRUCTURE_EXTENSION]: [],
      [STRUCTURE_TOWER]: [],
      [STRUCTURE_STORAGE]: [],
      [STRUCTURE_TERMINAL]: [],
      [STRUCTURE_LINK]: [],
      [STRUCTURE_ROAD]: [],
      [STRUCTURE_CONTAINER]: [],
      [STRUCTURE_EXTRACTOR]: [],
      [STRUCTURE_LAB]: [],
      [STRUCTURE_NUKER]: [],
      [STRUCTURE_OBSERVER]: [],
      [STRUCTURE_RAMPART]: [],
      [STRUCTURE_WALL]: [],
      [STRUCTURE_POWER_SPAWN]: [],
    };

    this.plansRcl = {};
  }

  private plan(): void {
    this.resetPlanCache();

    const memoryPlans = Memory.POS.colonies[this.colony.roomName].plans;

    // If we have plans in memory, read it into cache unpacked
    if (memoryPlans && Object.keys(memoryPlans).length) {
      for (const structureType in memoryPlans) {
        const packedPosList =
          memoryPlans[structureType as BuildableStructureConstant];

        if (packedPosList) {
          this.plans![structureType as BuildableStructureConstant] =
            unpackPosList(packedPosList);
        }
      }
      // Simply copy this directly to cache
      this.plansRcl = Memory.POS.colonies[this.colony.roomName].plansRcl;
    } else {
      // Plan
      this.planBunker();
      this.pruneBunkerRoads();
      this.planMainRoomRoutes();
      this.pruneExtensions();
      // this.planWallsRamparts();
      this.planControllerProtection();

      for (const roomName of this.colony.outpostNames) {
        this.planOutpostRoutes(roomName, this.colony.rcl);
      }

      new RoomVisual(this.colony.roomName).text(
        'saving plans to memory',
        25,
        25
      );

      // Save to memory
      this.savePlansToMemory();
    }
  }

  private savePlansToMemory(): void {
    Memory.POS.colonies[this.colony.roomName].plans = {};
    Memory.POS.colonies[this.colony.roomName].plansRcl = this.plansRcl || {};

    for (const structureType in this.plans) {
      const plans = this.plans[structureType as BuildableStructureConstant];
      if (plans?.length) {
        Memory.POS.colonies[this.colony.roomName].plans[
          structureType as BuildableStructureConstant
        ] = packPosList(plans);
      }
    }
  }

  private planBunker(): void {
    this.plans = Object.assign(
      this.plans,
      generatePlans(this.bunkerCenter!, plans)
    );
  }

  /**
   * We don't take extra perimeter of extensions into account when finding best bunker pos,
   * so we should remove:
   * - any that have a container or link plan in the same pos
   * - any that are on a wall to save a bit of CPU when placing them later
   */
  private pruneExtensions(): void {
    const containers = this.plans!.container || [];
    const links = this.plans!.link || [];
    const terrain = new Room.Terrain(this.colony.roomName);

    this.plans!.extension = (this.plans!.extension || []).filter(extPos => {
      // Check container/link
      if (
        links.some(linkPos => linkPos.isEqualTo(extPos)) ||
        containers.some(containerPos => containerPos.isEqualTo(extPos))
      ) {
        return false;
      }

      // Check wall terrain
      if (terrain.get(extPos.x, extPos.y) === TERRAIN_MASK_WALL) {
        return false;
      }

      return true;
    });
  }

  /** Remove bunker roads on walls so we don't attempt to use them for other paths */
  private pruneBunkerRoads(): void {
    const roads = this.plans!.road || [];
    const terrain = new Room.Terrain(this.colony.roomName);

    this.plans!.road = roads.filter(
      roadPos => terrain.get(roadPos.x, roadPos.y) !== TERRAIN_MASK_WALL
    );
  }

  private planControllerProtection(): void {
    this.plans![STRUCTURE_RAMPART]!.push(
      ...this.colony.controller.pos.getAdjacentPositions()
    );
  }

  private planMainRoomRoutes(): void {
    const bunkerCenter = this.bunkerCenter!;
    const controller = this.colony.controller;
    const mineral = this.colony.mineral;
    const sources = this.colony.sources.filter(
      source =>
        source.pos.roomName === this.colony.roomName && source instanceof Source
    );

    /** Sources and controller sorted by farthest first */
    const targets: (StructureController | Source | Mineral)[] = [
      controller,
      ...(sources as Source[]),
    ].sort(
      (a, b) => b.pos.getRangeTo(bunkerCenter) - a.pos.getRangeTo(bunkerCenter)
    );

    // Push mineral onto the end if available
    if (mineral) targets.push(mineral);

    /** Base center only pathable by spawning, so start above center spawn */
    const startPos = new RoomPosition(
      bunkerCenter.x,
      bunkerCenter.y - 3,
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
      if (pos.x === this.bunkerCenter!.x && pos.y === this.bunkerCenter!.y) {
        continue;
      }

      // Don't try to place roads on exits
      if (pos.x === 0 || pos.y === 0 || pos.x === 49 || pos.y === 49) {
        continue;
      }

      const isDuplicate = this.plans!.road!.find(plan => plan.isEqualTo(pos));
      const plansRclKey = STRUCTURE_ROAD + '_' + packPos(pos);

      if (isDuplicate) {
        if (
          // If minRcl was provided
          minRcl &&
          // And there is an existing entry in plansRcl
          this.plansRcl![plansRclKey] &&
          // and the provided minRcl is lower than existing min
          minRcl < (parsePlansRcl(this.plansRcl![plansRclKey]).min || Infinity)
        ) {
          this.plansRcl![plansRclKey] = serializePlansRcl(
            minRcl,
            this.plansRcl![plansRclKey]
              ? parsePlansRcl(this.plansRcl![plansRclKey]).max
              : undefined
          );
        }
      } else {
        // Not duplicate, place plan
        this.plans!.road!.push(pos);

        // Update plansRcl
        if (minRcl) {
          this.plansRcl![plansRclKey] = serializePlansRcl(minRcl);
        }
      }
    }
  }

  /** Add container plan at last position of path to target,
   *  or second to last if controller
   */
  private planContainerPos(
    target: StructureController | Source | Mineral | SourceProto,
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

  /**
   * ~~Plan min cut ramparts, overwrite rampart plans with this if cheaper than bunker ramparts.~~
   * "I mean if you're using a bunker layout you should also rampart it like one" - qnz
   *
   * Just use the bunker ramparts
   */
  // private planWallsRamparts(): void {
  //   const bunkerRamparts = this.plans![STRUCTURE_RAMPART] || [];

  //   // Protect bunker
  //   const center = this.bunkerCenter!;
  //   const padding = 3;
  //   const rectArray: Rectangle[] = [
  //     {
  //       x1: Math.max(center.x - 6 - padding, 0),
  //       y1: Math.max(center.y - 6 - padding, 0),
  //       x2: Math.min(center.x + 6 + padding, 49),
  //       y2: Math.min(center.y + 6 + padding, 49),
  //     },
  //   ];

  //   // Limit max range to 15
  //   const maxRange = 15;
  //   const bounds: Rectangle = {
  //     x1: Math.max(center.x - maxRange, 0),
  //     y1: Math.max(center.y - maxRange, 0),
  //     x2: Math.min(center.x + maxRange, 49),
  //     y2: Math.min(center.y + maxRange, 49),
  //   };

  //   // Get Min cut
  //   // Positions is an array where to build walls/ramparts
  //   const minCutPositions = getCutTiles(
  //     this.colony.roomName,
  //     rectArray,
  //     true,
  //     2,
  //     false,
  //     bounds
  //   );

  //   // Remove bunker ramparts, and replace with min cut if they will be cheaper
  //   if (minCutPositions.length < bunkerRamparts.length) {
  //     console.log('MIN CUT RAMPARTS CHEAPER, DELETING BUNKER RAMPARTS');
  //     this.plans![STRUCTURE_RAMPART] = [];

  //     // Add plans
  //     minCutPositions.forEach(pos => {
  //       // Skip duplicate controller protection
  //       if (this.colony.controller.pos.isNearTo(pos.x, pos.y)) {
  //         return;
  //       }

  //       // Add rampart to plans
  //       this.plans![STRUCTURE_RAMPART]!.push(
  //         new RoomPosition(pos.x, pos.y, this.colony.roomName)
  //       );
  //     });
  //   } else {
  //     console.log('MIN CUT RAMPARTS MORE EXPENSIVE, KEEPING BUNKER RAMPARTS');
  //   }
  // }

  /** Plan routes, called by Colony.addRoom() */
  public planOutpostRoutes(roomName: string, minRcl: number): void {
    if (this.colony.memory.outpostsPlanned.includes(roomName)) {
      return;
    }

    // Delete previous container plans in this outpost if any
    this.plans!.container =
      this.plans!.container?.filter(plan => plan.roomName !== roomName) || [];

    const bunkerCenter = this.bunkerCenter!;

    // const sources = this.colony.sources
    const sources = new RoomIntel(roomName).sources
      .filter(source => source.pos.roomName === roomName)
      .sort(
        (a, b) =>
          b.pos.getRangeTo(bunkerCenter) - a.pos.getRangeTo(bunkerCenter)
      );

    /** Base center only pathable by spawning, so start above center spawn */
    const startPos = new RoomPosition(
      bunkerCenter.x + 1,
      bunkerCenter.y - 2,
      bunkerCenter.roomName
    );

    for (const source of sources) {
      const goal = { pos: source.pos, range: 1 };

      const ret = PathFinder.search(startPos, goal, {
        plainCost: 2,
        swampCost: 10,
        maxOps: 5000,
        roomCallback: _roomName => {
          const cm = this.getPlanCostMatrix(undefined, _roomName);

          if (Game.rooms[_roomName]) {
            Traveler.addStructuresToMatrix(Game.rooms[_roomName], cm, 1);

            for (const obs of this.colony.softObstacles) {
              cm.set(
                obs.pos.x,
                obs.pos.y,
                Math.max(10, cm.get(obs.pos.x, obs.pos.y))
              );
            }
          }

          // Avoid getting too close to other sources
          if (roomName === _roomName) {
            for (const _source of sources) {
              if (source === _source) continue;
              // Range 1 since no links in outposts
              for (const pos of _source.pos.getAdjacentPositions(1)) {
                cm.set(pos.x, pos.y, Math.max(10, cm.get(pos.x, pos.y)));
              }
            }
          }

          return cm;
        },
      });

      // This should never really happen
      if (ret.incomplete || !ret.path.length) {
        global.kernel.logger.warn(
          roomName,
          'RoomPlanner: no path found to',
          source,
          ret.ops,
          ret.cost
        );
        return;
      }

      if (!this.plans![STRUCTURE_CONTAINER]) {
        this.plans![STRUCTURE_CONTAINER] = [];
      }
      this.planContainerPos(source, ret.path);

      if (!this.plans![STRUCTURE_ROAD]) {
        this.plans![STRUCTURE_ROAD] = [];
      }
      this.addRoadsToPlans(ret.path.slice(0, -1), minRcl);
    }

    this.savePlansToMemory();
    this.colony.memory.outpostsPlanned.push(roomName);
  }

  /** Adds road plans as cost of 1, all other non-walkable plans as 0xff */
  public getPlanCostMatrix(
    cm?: CostMatrix,
    roomName = this.colony.roomName
  ): CostMatrix {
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
        if (pos.roomName === roomName) {
          cm.set(pos.x, pos.y, cost);
        }
      }
    }

    return cm;
  }
}
