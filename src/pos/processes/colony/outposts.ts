import { FlagCache } from 'classes/FlagCache';
import { config } from 'config';
import {
  getReachableAdjacentRooms,
  scoreRoomAsOutpost,
} from 'utils/calculations/expansion';
import { ProcessType } from '..';
import { LifetimeScoutProcessData } from '../lifetime/scout';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface RoomMemory {
    /** Each colony gets an array of [energyPerTick, spawnTime, tick] */
    score?: {
      [colonyName: string]: [number, number, number];
    };
  }
}

export interface OutpostsManagementProcessData extends ColonySubProcessData {
  /** Names of scout creeps */
  scouts: string[];

  /** Names of all rooms within 2 of main colony room */
  candidates?: string[];

  /** Last tick we added an outpost */
  lastExpansionTick?: number;

  /** Last tick we abandoned an outpost */
  lastAbandonTick?: number;

  /** Only abandon an outpost if spawn time has been above limit for `ABANDON_DELAY_TICKS` */
  highSpawnTimeCounter?: number;
}

/** Handles claiming and abandoning all outposts for a single colony */
export class OutpostsManagementProcess extends ColonySubProcess<OutpostsManagementProcessData> {
  type: ProcessType = 'OUTPOSTS_MGMT';

  private NUM_SCOUTS = 1;
  private MIN_SCORE_LOW_RCL = 5;
  private MIN_SCORE_HIGH_RCL = 4;
  private RESCORE_OUTPOST = 1000;
  private EXPANSION_THROTTLE_TICKS = 500;
  private ABANDON_THROTTLE_TICKS = 2000; // Should be >1500 to account for spawn time needs before next expansion decision
  /** Abandon worst outpost if current spawn time is > N% of total available */
  private ABANDON_SPAWN_TIME_RATIO = 0.85;
  /** Find new outpost if current spawn time + outpost spawn time is < N% of total available */
  private EXPAND_SPAWN_TIME_RATIO = 0.65;
  /** Only abandon an outpost if spawn time has been over limit for this amount of consecutive ticks */
  private ABANDON_DELAY_TICKS = 500;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !config.USE_OUTPOSTS
    ) {
      this.complete = true;
      return;
    }

    // Initialize possible outpost rooms
    if (!this.data.candidates) {
      this.data.candidates = this.getCandidateRooms();
    }

    // Remove dead creeps
    this.data.scouts = this.data.scouts.filter(name => Game.creeps[name]);

    // Spawn scouts if needed
    this.spawnScouts();

    // Handle expansion
    this.handleExpansion();

    // Visualize scout data
    this.mapVisuals();
  }

  private spawnScouts(): void {
    // Spawn scouts at RCL 1 so most all rooms are scouted by 2
    // TODO: Use observer instead if we have one
    if (
      this.data.scouts.length < this.NUM_SCOUTS &&
      this.colony!.census.get().HARVESTER.length &&
      this.colony!.census.get().TRANSPORTER.length
    ) {
      const creepName = this.spawnCreep(
        this.name + 'scout',
        'S',
        'scout',
        // Boost spawn priority for rcl 1 only to scout rooms ASAP
        this.colony!.rcl <= 1 ? config.priority.FILLER : config.priority.SCOUT,
        this.name
      );

      if (creepName) {
        this.data.scouts.push(creepName);

        this.kernel.spawnProcess<LifetimeScoutProcessData>(
          'SCOUT',
          'lifetime-' + creepName,
          config.priority.SCOUT,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
          },
          this.name
        );
      }
    } else {
      this.colony?.removeFromSpawnQueue(this.name + 'scout');
    }
  }

  /** Get all rooms accessible from rooms adjacent to the main colony room, max distance of 1 */
  private getCandidateRooms(): string[] {
    return getReachableAdjacentRooms(this.colony!.roomName);
  }

  private handleExpansion(): void {
    const currentOutposts = Memory.POS.colonies[this.colony!.roomName].outposts;

    const maxSpawnTime = this.colony!.maxSpawnTime;
    const currentSpawnTime = this.colony!.currentSpawnTime;

    // Downsize if needed if we're N% over max spawn time for N consecutive ticks
    if (
      currentOutposts.length &&
      currentSpawnTime > maxSpawnTime * this.ABANDON_SPAWN_TIME_RATIO &&
      (!this.data.lastAbandonTick ||
        Game.time - this.data.lastAbandonTick > this.ABANDON_THROTTLE_TICKS)
    ) {
      // Delay this, don't downsize immediately if we go over spawn limit
      if (!this.data.highSpawnTimeCounter) {
        this.data.highSpawnTimeCounter = 0;
      }
      this.data.highSpawnTimeCounter++;
      if (this.data.highSpawnTimeCounter < this.ABANDON_DELAY_TICKS) {
        return;
      }

      const worstRoom = _.min(currentOutposts, roomName => {
        const score = Memory.rooms[roomName]?.score?.[this.colony!.roomName];
        if (!score || !score[1]) return Infinity;
        return score[0] / score[1]; // Energy per tick / spawn time needed
      });

      if (typeof worstRoom === 'string') {
        this.colony!.removeOutpost(worstRoom);
        this.data.lastAbandonTick = Game.time;
      }

      return;
    } else {
      delete this.data.highSpawnTimeCounter;
    }

    // Don't expand again until timer expires
    if (
      this.data.lastExpansionTick &&
      Game.time - this.data.lastExpansionTick < this.EXPANSION_THROTTLE_TICKS
    ) {
      return;
    }

    // Don't expand if we're behind on spawning already
    if (this.colony!.memory.spawnQueue.length) {
      return;
    }

    // Don't waste cpu if we don't need another outpost
    if (
      currentSpawnTime > maxSpawnTime ||
      currentOutposts.length >= this.maxOutpostAmount()
    ) {
      return;
    }

    const possibleRooms: string[] = [];

    for (const roomName of this.data.candidates!) {
      // Skip if not scouted
      if (!Memory.rooms[roomName]?.tick) {
        continue;
      }

      // Skip if already colonized either by us or another colony
      const colony = Memory.rooms[roomName].colony;
      if (colony) continue;

      possibleRooms.push(roomName);
    }

    const bestRoom = this.getBestRoom(possibleRooms);

    if (bestRoom) {
      this.colony!.addOutpost(bestRoom);
      this.data.lastExpansionTick = Game.time;
    }
    return;
  }

  private getBestRoom(rooms: string[]): string | undefined {
    const bunkerCenter = this.colony!.roomPlanner.bunkerCenter;
    if (!bunkerCenter || !rooms.length) return;

    // If room not scored by this colony, score it, then return all scores
    const scored = rooms.map(roomName => {
      const roomMem = Memory.rooms[roomName];

      if (!roomMem.score) {
        roomMem.score = {};
      }

      if (
        //! LEAVE THESE CHECKS TO CLEAN UP OLD MEMORY
        !Array.isArray(roomMem.score[this.colony!.roomName]) ||
        isNaN(roomMem.score[this.colony!.roomName][0]) ||
        isNaN(roomMem.score[this.colony!.roomName][1]) ||
        isNaN(roomMem.score[this.colony!.roomName][2]) ||
        Game.time - roomMem.score[this.colony!.roomName][2] >
          this.RESCORE_OUTPOST
      ) {
        const { energy, spawnTime } = scoreRoomAsOutpost(
          roomName,
          bunkerCenter
        );

        roomMem.score[this.colony!.roomName] = [energy, spawnTime, Game.time];
      }

      return {
        roomName,
        energyPerTick: roomMem.score[this.colony!.roomName][0],
        spawnTime: roomMem.score[this.colony!.roomName][1],
      };
    });

    this.logger.debug(
      this.colony!.roomName,
      'outposts manager',
      JSON.stringify(scored, null, 2)
    );

    const currentSpawnTime = this.colony!.currentSpawnTime;
    const maxSpawnTime = this.colony!.maxSpawnTime;
    const remainingSpawnTime =
      maxSpawnTime * this.EXPAND_SPAWN_TIME_RATIO - currentSpawnTime;

    const sortedByEnergy = scored.sort(
      (a, b) => b.energyPerTick - a.energyPerTick
    );

    for (const score of sortedByEnergy) {
      // Sorted by max first, so if this is too low all of them are
      if (score.energyPerTick < this.minScore()) return;

      // Can't afford the spawn time, continue to next
      if (score.spawnTime > remainingSpawnTime) continue;

      // Found best room
      return score.roomName;
    }

    return;
  }

  private minScore(): number {
    if (this.colony!.rcl < 5) {
      return this.MIN_SCORE_LOW_RCL;
    }

    return this.MIN_SCORE_HIGH_RCL;
  }

  /** Limit based on energy we want to be wasting on repairs */
  private maxOutpostAmount(): number {
    switch (this.colony!.rcl) {
      case 2:
      case 3:
      case 4:
      case 5:
      case 6:
        return 4;
      case 7:
        return 6;
      case 8:
        return 8;
    }

    return 0;
  }

  private mapVisuals(): void {
    if (
      !FlagCache.getByType('VISUALIZE_OUTPOSTS', this.colony!.roomName).length
    ) {
      return;
    }

    for (const roomName of this.data.candidates!) {
      const mem = Memory.rooms[roomName];
      if (!mem?.tick) continue;

      // This is now handled by VISUALIZE_EXPANSION flag
      // // Last scouting tick
      // Game.map.visual.text(
      //   '' + (mem.tick - Game.time),
      //   new RoomPosition(25, 25, roomName)
      // );

      if (mem.colony && mem.colony !== this.colony!.roomName) continue;

      // Colony it belongs to
      if (mem.colony) {
        Game.map.visual.text(mem.colony, new RoomPosition(3, 46, roomName), {
          fontSize: 4,
          color: '#b99cfb',
          align: 'left',
          opacity: 0.9,
        });
      }

      let y = 4;

      // Scores
      if (mem.score?.[this.colony!.roomName]) {
        Game.map.visual.text(
          'E/T: ' +
            Math.max(
              -1,
              Math.round(mem.score[this.colony!.roomName][0] * 100) / 100
            ),
          new RoomPosition(46, y, roomName),
          { align: 'right', fontSize: 5 }
        );
        y += 6;
        Game.map.visual.text(
          'ST: ' +
            Math.max(
              -1,
              Math.round(mem.score[this.colony!.roomName][1] * 100) / 100
            ),
          new RoomPosition(46, y, roomName),
          { align: 'right', fontSize: 5 }
        );
        y += 6;
        Game.map.visual.text(
          'LS: ' + (mem.score[this.colony!.roomName][2] - Game.time),
          new RoomPosition(46, y, roomName),
          { align: 'right', fontSize: 5 }
        );
        y += 6;
      }

      // Abandoned ticks
      if (mem.abandoned) {
        Game.map.visual.text(
          '' + Math.max(mem.abandoned - Game.time),
          new RoomPosition(46, y, roomName),
          { align: 'right', fontSize: 5, color: '#ffaacc' }
        );
        y += 6;
      }
    }

    for (const creepName of this.data.scouts) {
      Game.map.visual.circle(
        new RoomPosition(8, 42, Game.creeps[creepName].room.name),
        { fill: '#44ff88', radius: 4 }
      );
    }
  }
}
