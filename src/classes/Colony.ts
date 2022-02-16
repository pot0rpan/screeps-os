import { cacheForTicks, cacheInHeap, cacheInTick } from 'utils/cache';
import { isSim } from 'utils';
import { Budget, ColonyBudgetPriorities } from './Budget';
import { BodyPartLimit, BodyTier, CreepType } from './CreepBuilder';
import { Empire } from './Empire';
import {
  BuildingPlansPacked,
  BuildingPlansRcl,
  RoomPlanner,
} from './RoomPlanner';
import { RoomIntel, SourceProto } from './RoomIntel';
import { shouldStillAbandon } from 'utils/calculations/expansion';
import { Census } from './Census';
import { Kernel } from 'pos/os/Kernel';
import { ColonyAlchemyMemory, Alchemy } from './Labs';
import { SquadMemory, SquadOpts } from 'pos/processes/colony/squads';
import { config } from 'config';

declare global {
  interface RoomMemory {
    /** Colony this room belongs to */
    colony?: string;
  }
}

export interface ColonyMemory {
  spawnQueue: SpawnQueueItem[];

  /** Game.time when each rcl is first achieved */
  rcls: number[];

  /** Packed building plans */
  plans: BuildingPlansPacked;

  /** structureType_packedPos: Min RCL override */
  plansRcl: BuildingPlansRcl;

  /** Packed bunker center coord */
  bunkerCenter?: string;

  /** Budget priority multipliers, not actual amounts */
  budget: ColonyBudgetPriorities;

  /** Budget modifier for storage levels */
  budgetMod: number;

  /** Names of outposts, not main colony room */
  outposts: string[];

  /** Link transfer queue */
  linkQueue: LinkQueueItem[];

  /** Market budget, no colony gets to spend credits unless it has made credits */
  marketBudget?: number;

  /** Lab stuff */
  lab?: ColonyAlchemyMemory;

  /** Squad stuff */
  squads?: { [id: string]: SquadMemory };

  abandon?: boolean;
}

export interface SpawnQueueItem {
  key: string;
  type: CreepType;
  priority: number;
  name: string;

  /** Soft limit for a single body part */
  limit?: BodyPartLimit;

  /** Tier so body can be sized according to the boosts it'll be getting */
  tier?: BodyTier;

  /** Compound amounts needed for boosting this creep: [compound, amount] */
  boostCompounds?: [MineralCompoundConstant, number][];

  /** Process to suspend for 1 tick upon spawning since creep won't be available until next tick */
  suspendProc?: string;

  /** Internal, used to keep more real-time creep sizes */
  _tick?: number;
}

export interface LinkQueueItem {
  /** Packed link ID to tranfer energy from */
  from: string;

  /** Packed link ID to transfer energy to */
  to: string;

  /** Internal, used to remove stale requests */
  ts: number;
}

export const SPAWN_STATE_WAIT = 'WAIT';
export const SPAWN_STATE_SPAWNING = 'SPAWNING';
export const SPAWN_STATE_NOT_FOUND = false;

export type SpawnState =
  | typeof SPAWN_STATE_WAIT
  | typeof SPAWN_STATE_SPAWNING
  | typeof SPAWN_STATE_NOT_FOUND;

export class Colony {
  roomName: string;
  kernel: Kernel;
  empire: Empire;
  roomPlanner: RoomPlanner;
  budget: Budget;
  census: Census;
  alchemy: Alchemy;

  constructor(roomName: string, empire: Empire, kernel: Kernel) {
    this.roomName = roomName;
    this.kernel = kernel;
    this.empire = empire;
    this.roomPlanner = new RoomPlanner(this);
    this.budget = new Budget(this);
    this.census = new Census(this, kernel);
    this.alchemy = new Alchemy(this);

    // Backwards compat - remove later
    if (!this.memory.linkQueue) {
      this.memory.linkQueue = [];
    }
    if (!this.memory.squads) {
      this.memory.squads = {};
    }
  }

  public get memory(): ColonyMemory {
    return Memory.POS.colonies[this.roomName];
  }

  public get creeps(): Creep[] {
    return cacheInTick(this.roomName + '_creeps', () =>
      _.flatten(
        _.map(this.census.get(), names => names.map(name => Game.creeps[name]))
      ).filter(creep => !!creep)
    );
  }

  public get squads(): {
    [id: string]: SquadMemory;
  } {
    if (!this.memory.squads) this.memory.squads = {};
    return this.memory.squads;
  }

  /** Adds new squad and returns true unless squad ID is already taken */
  public addSquad(id: string, opts: SquadOpts): boolean {
    if (this.squads[id]) return false;
    this.squads[id] = { creeps: [], ...opts };
    return true;
  }

  public removeSquad(id: string): boolean {
    return delete this.squads[id];
  }

  /** Get all sources in main room and outposts */
  public get sources(): (Source | SourceProto)[] {
    return cacheInTick(this.roomName + '_colonySources', () => {
      const roomNames = this.outpostNames.concat(this.roomName);

      let sources: (Source | SourceProto)[] = [];

      for (const roomName of roomNames) {
        sources = sources.concat(new RoomIntel(roomName).sources);
      }

      // Ignore annoying sources in sim, room doesn't matter since no remotes in sim
      if (isSim()) {
        sources = sources.filter(
          src => !src.pos.isEqualTo(6, 44) && !src.pos.isEqualTo(35, 2)
        );
      }

      return sources;
    });
  }

  public get spawns(): StructureSpawn[] {
    return this.room.find(FIND_MY_SPAWNS, {
      filter: spawn => spawn.isActive(),
    });
  }

  public get extensions(): StructureExtension[] {
    const ids = cacheForTicks(this + '_extensions__ids', 20, () => {
      const plans = this.roomPlanner.plans?.extension || [];
      const ids: Id<StructureExtension>[] = [];

      for (const pos of plans) {
        const ext = pos
          .lookFor(LOOK_STRUCTURES)
          .find(
            struct =>
              struct.structureType === STRUCTURE_EXTENSION && struct.isActive()
          ) as StructureExtension | undefined;

        if (ext) ids.push(ext.id);
      }

      return ids;
    });

    const extensions: StructureExtension[] = [];

    for (const id of ids) {
      const ext = Game.getObjectById(id);
      if (ext) extensions.push(ext);
    }

    return extensions;
  }

  public get storage(): StructureStorage | RoomPosition | undefined {
    if (this.room.storage?.isActive()) return this.room.storage;

    return this.roomPlanner.plans?.storage?.[0];
  }

  public get terminal(): StructureTerminal | RoomPosition | undefined {
    if (this.room.terminal?.isActive()) return this.room.terminal;

    return this.roomPlanner.plans?.terminal?.[0];
  }

  /** Get container or planned position for this source or mineral */
  public sourceContainer(
    sourceId: Id<Source | Mineral>
  ): StructureContainer | RoomPosition | undefined {
    const source = Game.getObjectById(sourceId);
    if (!source) return;

    const containerPos = this.roomPlanner.plans?.container?.find(pos =>
      pos.inRangeTo(source.pos, 1)
    );

    const container = containerPos
      ?.lookFor(LOOK_STRUCTURES)
      .find(struct => struct.structureType === STRUCTURE_CONTAINER) as
      | StructureContainer
      | undefined;

    if (container) return container;

    return containerPos;
  }

  /** Get link for this source */
  public sourceLink(sourceId: Id<Source>): StructureLink | undefined {
    const source = Game.getObjectById(sourceId);
    if (!source) return;

    const linkPos = this.roomPlanner.plans?.link?.find(pos =>
      pos.inRangeTo(source.pos, 2)
    );

    return linkPos
      ?.lookFor(LOOK_STRUCTURES)
      .find(
        struct => struct.structureType === STRUCTURE_LINK && struct.isActive()
      ) as StructureLink | undefined;
  }

  public get controller(): StructureController {
    return this.room.controller!;
  }

  /** Get container or planned position for this controller */
  public get controllerContainer():
    | StructureContainer
    | RoomPosition
    | undefined {
    const container = this.controller.pos
      .findInRange<StructureContainer>(FIND_STRUCTURES, 2)
      .find(struct => struct.structureType === STRUCTURE_CONTAINER);

    if (container) return container;

    return this.roomPlanner.plans?.container?.find(
      pos => pos.getRangeTo(this.controller) <= 2
    );
  }

  public get controllerLink(): StructureLink | undefined {
    return this.controller.pos
      .findInRange<StructureLink>(FIND_STRUCTURES, 2)
      .find(
        struct => struct.structureType === STRUCTURE_LINK && struct.isActive()
      );
  }

  public get centerLink(): StructureLink | undefined {
    return this.roomPlanner.bunkerCenter
      ?.findInRange<StructureLink>(FIND_STRUCTURES, 1)
      .find(
        struct => struct.structureType === STRUCTURE_LINK && struct.isActive()
      );
  }

  /** Returns all construction sites in main room and outposts, main room sites first */
  public get constructionSites(): ConstructionSite[] {
    if (this.rcl < 2) return [];
    const sites: ConstructionSite[] = [];

    for (const room of this.allRooms) {
      sites.push(...room.findConstructionSites());
    }

    return sites;
  }

  public get rcl(): number {
    return this.controller.level ?? 0;
  }

  public get allRooms(): Room[] {
    return [this.room].concat(this.outposts);
  }

  public get room(): Room {
    return Game.rooms[this.roomName];
  }

  /** Get visible outpost Room objects */
  public get outposts(): Room[] {
    return this.outpostNames
      .map(roomName => Game.rooms[roomName])
      .filter(room => !!room);
  }

  /** Get all outpost names for this colony */
  public get outpostNames(): string[] {
    // Filter out recently abandoned rooms
    return this.memory.outposts.filter(
      roomName => !shouldStillAbandon(roomName)
    );
  }

  public get mineral(): Mineral | undefined {
    const mineral = new RoomIntel(this.roomName).mineral;
    if (mineral instanceof Mineral) return mineral;
    return;
  }

  public get extractor(): StructureExtractor | undefined {
    return new RoomIntel(this.roomName).mineral?.pos
      .lookFor(LOOK_STRUCTURES)
      .find(struct => struct.structureType === STRUCTURE_EXTRACTOR) as
      | StructureExtractor
      | undefined;
  }

  public get towers(): StructureTower[] {
    if (this.rcl < 3) return [];

    return this.room.find(FIND_MY_STRUCTURES, {
      filter: struct =>
        struct.structureType === STRUCTURE_TOWER && struct.isActive(),
    });
  }

  public get ramparts(): StructureRampart[] {
    if (this.rcl < config.RAMPARTS_RCL) return [];

    return this.room.find<StructureRampart>(FIND_MY_STRUCTURES, {
      filter: struct =>
        struct.structureType === STRUCTURE_RAMPART &&
        (struct.pos.inRangeTo(this.roomPlanner.bunkerCenter!, 6) ||
          struct.pos.isNearTo(this.controller)),
    });
  }

  public get labs(): StructureLab[] {
    return cacheInTick(this.roomName + '_labs', () =>
      this.room.find<StructureLab>(FIND_MY_STRUCTURES, {
        filter: struct =>
          struct.structureType === STRUCTURE_LAB && struct.isActive(),
      })
    );
  }

  public get inputLabs(): StructureLab[] {
    const inputLabPositions = (this.roomPlanner.plans?.lab || []).slice(0, 2);

    // More loops this way, but they're at least always in the same order
    return inputLabPositions
      .map(pos => this.labs.find(lab => lab.pos.isEqualTo(pos)))
      .filter(lab => !!lab) as StructureLab[];
  }

  public get outputLabs(): StructureLab[] {
    return cacheInTick(this.roomName + '_outpostLabs', () => {
      const inputLabPositions = (this.roomPlanner.plans?.lab || []).slice(0, 2);

      const boostLabs = this.boostLabs.map(lab => lab.id);

      return this.labs.filter(lab => {
        // Make sure it's not an input lab
        for (const pos of inputLabPositions) {
          if (lab.pos.isEqualTo(pos)) return false;
        }

        // Make sure it's not currently a boost lab
        if (boostLabs.includes(lab.id)) return false;

        return true;
      });
    });
  }

  public get boostLabs(): StructureLab[] {
    const labs: StructureLab[] = [];

    for (const req of this.memory.lab?.boosts || []) {
      if (!req.lab) continue; // .lab only assigned once request starts being handled
      const lab = Game.getObjectById(req.lab);
      if (lab) labs.push(lab);
    }

    return labs;
  }

  public get observer(): StructureObserver | undefined {
    return cacheInTick(this.roomName + '_observer', () => {
      if (this.rcl < 8) return;

      return this.roomPlanner.plans?.observer?.[0]
        ?.lookFor(LOOK_STRUCTURES)
        .find(struct => struct.structureType === STRUCTURE_OBSERVER) as
        | StructureObserver
        | undefined;
    });
  }

  public get softObstacles(): { pos: RoomPosition }[] {
    return cacheInHeap(this.roomName + '_softObstacles', () => {
      const positions = this.controller.pos.getAdjacentPositions(3);

      if (this.mineral) {
        positions.push(...this.mineral.pos.getAdjacentPositions(1));
      }

      for (const source of this.sources) {
        positions.push(...source.pos.getAdjacentPositions(1));
      }

      return positions.map(pos => ({ pos }));
    });
  }

  public get currentSpawnTime(): number {
    return cacheForTicks(
      this.roomName + '_currentSpawnTime',
      10,
      () => _.sum(this.creeps, creep => creep.body.length) * CREEP_SPAWN_TIME
    );
  }

  public get maxSpawnTime(): number {
    return cacheForTicks(
      this.roomName + '_maxSpawnTime',
      69,
      () => this.spawns.length * CREEP_LIFE_TIME
    );
  }

  public addToSpawnQueue(
    key: string,
    type: CreepType,
    name: string,
    priority: number,
    suspendProc?: string,
    opts: {
      limit?: BodyPartLimit;
      tier?: BodyTier;
      boostCompounds?: SpawnQueueItem['boostCompounds'];
    } = {}
  ): void {
    if (!this.checkSpawnQueue(key)) {
      this.memory.spawnQueue.push({
        key,
        type,
        name,
        priority,
        suspendProc,
        limit: opts.limit,
        tier: opts.tier,
        boostCompounds: opts.boostCompounds,
        _tick: Game.time,
      });
    }
  }

  public checkSpawnQueue(key: string): SpawnState {
    this.cleanSpawnQueue();

    const foundInQueue = this.memory.spawnQueue.find(item => item.key === key);

    if (foundInQueue) {
      // Assume calling proc still wants to spawn this creep, so update tick to avoid cleaning
      // If they don't want to spawn anymore, they can handle removing from queue
      foundInQueue._tick = Game.time;

      return SPAWN_STATE_WAIT;
    }

    const spawning = this.spawns.find(
      spawn => spawn.spawning && spawn.memory.key === key
    );

    if (spawning) {
      return SPAWN_STATE_SPAWNING;
    }

    return SPAWN_STATE_NOT_FOUND;
  }

  public removeFromSpawnQueue(key: string): void {
    this.memory.spawnQueue = this.memory.spawnQueue.filter(
      item => item.key !== key
    );
  }

  private cleanSpawnQueue(): void {
    cacheInTick(this.roomName + '_cleanSpawnQueue', () => {
      this.memory.spawnQueue = this.memory.spawnQueue.filter(
        ({ _tick }) => Game.time - (_tick || 0) < 20
      );
    });
  }

  public getNextInSpawnQueue(
    ignoreKeys: string[] = []
  ): SpawnQueueItem | undefined {
    this.cleanSpawnQueue();

    let queue = this.memory.spawnQueue;

    if (ignoreKeys.length) {
      queue = queue.filter(({ key }) => !ignoreKeys.includes(key));
    }

    if (!queue.length) return;

    return _.max(queue, 'priority');
  }

  /** Add a new room to this colony, returns `true` if successful */
  public addOutpost(roomName: string): boolean {
    // Make sure memory exists
    if (!Memory.rooms[roomName]) {
      Memory.rooms[roomName] = {};
    }

    // Make sure it's not taken already
    if (
      Memory.rooms[roomName].colony &&
      Memory.rooms[roomName].colony !== this.roomName
    ) {
      return false;
    }

    // Add this colony name to room memory so no other colonies take it
    Memory.rooms[roomName].colony = this.roomName;

    // Remove abandon tick to free up memory
    // Since this doesn't check the timer, whatever calls this function should verify it's safe
    delete Memory.rooms[roomName].abandoned;
    delete Memory.rooms[roomName].avoid;

    // Add it to colony memory so we start using it
    if (!this.memory.outposts.includes(roomName)) {
      this.memory.outposts.push(roomName);
    }

    this.roomPlanner.planOutpostRoutes(roomName, this.rcl);

    return true;
  }

  /** Stop using this room as an outpost */
  public removeOutpost(roomName: string): void {
    // Remove it from this colony's memory no matter what just in case
    this.memory.outposts = this.memory.outposts.filter(
      room => room !== roomName
    );

    // Leave room memory entry alone if owned by a different colony
    if (
      Memory.rooms[roomName]?.colony &&
      Memory.rooms[roomName].colony !== this.roomName
    ) {
      return;
    }

    // Remove room memory entry so other colonies see it's available
    delete Memory.rooms[roomName].colony;

    // Add tick it was abandoned so all colonies avoid it for a while
    Memory.rooms[roomName].abandoned = Game.time;
  }

  /**
   * Queue a link transfer
   * @param from Packed link ID to transfer from
   * @param to Packed link ID to transfer to
   */
  public queueLinkTransfer(from: string, to: string): void {
    const queue = this.memory.linkQueue;
    const ix = queue.findIndex(item => item.from === from && item.to === to);

    // Update timestamp or add to queue
    if (ix >= 0) {
      queue[ix].ts = Game.time;
    } else {
      queue.push({ from: from, to: to, ts: Game.time });
    }
  }

  /**
   * Cancel a previous link transfer
   * @param from Packed link ID to transfer from
   * @param to Packed link ID to transfer to
   */
  public cancelLinkTransfer(from: string, to: string): void {
    this.memory.linkQueue = this.memory.linkQueue.filter(
      item => item.from !== from && item.to !== to
    );
  }

  /** Get a _copy_ of the current link queue */
  public get linkQueue(): LinkQueueItem[] {
    return [...this.memory.linkQueue];
  }
}
