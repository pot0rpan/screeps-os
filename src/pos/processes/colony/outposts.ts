import { config } from 'config';
import { scoreRoomAsOutpost } from 'utils/calculations/expansion';
import { ProcessType } from '..';
import { LifetimeScoutProcessData } from '../lifetime/scout';
import { ColonySubProcess, ColonySubProcessData } from './colony';

declare global {
  interface RoomMemory {
    score?: { [colonyName: string]: number };
  }
}

export interface OutpostsManagementProcessData extends ColonySubProcessData {
  /** Names of scout creeps */
  scouts: string[];

  /** Names of all rooms within 2 of main colony room */
  candidates?: string[];
}

/** Handles claiming and abandoning all outposts for a single colony */
export class OutpostsManagementProcess extends ColonySubProcess<OutpostsManagementProcessData> {
  type: ProcessType = 'OUTPOSTS_MGMT';

  private NUM_SCOUTS = 1;
  private MIN_SCORE_LOW_RCL = 10;
  private MIN_SCORE_HIGH_RCL = 6.5;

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
    // Spawn scouts at RCL 1 so everything is scouted by 2
    if (this.data.scouts.length < this.NUM_SCOUTS) {
      const creepName = this.spawnCreep(
        this.name + 'scout',
        'S',
        'scout',
        config.priority.TRANSPORTER,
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
    }
  }

  /** Get all rooms accessible from rooms adjacent to the main colony room, max distance of 1 */
  private getCandidateRooms(): string[] {
    const exits = Object.values(Game.map.describeExits(this.colony!.roomName));

    const rooms = new Set(exits);

    for (const adjacentRoom of exits) {
      for (const roomName of Object.values(
        Game.map.describeExits(adjacentRoom)
      )) {
        if (
          roomName !== this.colony!.roomName &&
          Game.map.getRoomLinearDistance(this.colony!.roomName, roomName) === 1
        ) {
          rooms.add(roomName);
        }
      }
    }

    return [...rooms];
  }

  private handleExpansion(): void {
    if (
      Memory.POS.colonies[this.colony!.roomName].outposts.length >=
      this.targetOutpostAmount()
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

      if (!roomMem.score[this.colony!.roomName]) {
        roomMem.score[this.colony!.roomName] = scoreRoomAsOutpost(
          roomName,
          bunkerCenter
        );
      }

      return { roomName, score: roomMem.score[this.colony!.roomName] };
    });

    this.logger.debug(
      this.colony!.roomName,
      'outposts manager',
      JSON.stringify(scored, null, 2)
    );

    const max = _.max(scored, 'score');

    if (max.score < this.minScore()) return;
    return max.roomName;
  }

  private minScore(): number {
    if (this.colony!.rcl < 5) {
      return this.MIN_SCORE_LOW_RCL;
    }

    return this.MIN_SCORE_HIGH_RCL;
  }

  private targetOutpostAmount(): number {
    switch (this.colony!.rcl) {
      // case 3:
      // case 4:
      //   return 1;
      // case 5:
      //   return 2;
      // case 6:
      //   return 3;
      // case 7:
      //   return 5;
      // case 8:
      //   return 7;
      case 2:
      case 3:
        return 1;
      case 4:
        return 2;
      case 5:
        return 3;
      case 6:
        return 4;
      case 7:
        return 5;
      case 8:
        return 7;
    }

    return 0;
  }

  private mapVisuals(): void {
    for (const roomName of this.data.candidates!) {
      const mem = Memory.rooms[roomName];
      if (!mem?.tick) continue;
      Game.map.visual.text(
        '' + (mem.tick - Game.time),
        new RoomPosition(25, 25, roomName)
      );
      if (mem.score?.[this.colony!.roomName]) {
        Game.map.visual.text(
          '' +
            Math.max(
              -1,
              Math.round(mem.score[this.colony!.roomName] * 100) / 100
            ),
          new RoomPosition(46, 4, roomName),
          { align: 'right', fontSize: 5 }
        );
      }
      if (mem.abandoned) {
        Game.map.visual.text(
          '' + Math.max(-1, mem.abandoned - Game.time),
          new RoomPosition(46, 10, roomName),
          { align: 'right', fontSize: 5, color: '#ffccee' }
        );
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
