import { RoomIntel } from 'classes/RoomIntel';
import { cacheInHeap } from 'utils/cache';
import { packPos } from 'utils/packrat';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { OutpostsManagementProcess } from '../colony/outposts';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeScoutProcessData extends LifetimeProcessData {
  /** Target room */
  nextRoom?: string;
}

export class LifetimeScoutProcess extends LifetimeProcess<LifetimeScoutProcessData> {
  type: ProcessType = 'SCOUT';

  private MAX_SCOUT_DISTANCE = 8;

  run() {
    const creep = this.creep();

    if (!this.colony || !creep) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    creep.notifyWhenAttacked(false);

    // Scout room if we got there
    if (!this.data.nextRoom || creep.room.name === this.data.nextRoom) {
      if (creep.room.name !== this.colony.roomName) {
        new RoomIntel(creep.room.name).scanToMemory();
      }
      this.data.nextRoom = this.getNextRoom(creep, this.data.nextRoom);
    }

    // Get next room to scout, or bounce on exit and check next tick
    if (!this.data.nextRoom) {
      return;
    }

    // Wave to or scold neighbors, ignore invaders
    if (
      !creep.room.memory.colony &&
      creep.room.name !== this.colony.roomName &&
      creep.room.find(FIND_HOSTILE_CREEPS, {
        filter: hostile => !hostile.isNpc(),
      }).length
    ) {
      creep.say(creep.room.memory.abandoned ? '👀' : '👋', true);
    } else {
      creep.say(this.data.nextRoom);
    }

    // Move to the room
    this.fork<MoveProcessData>('MOVE', this.name + '-MOVE', this.priority - 2, {
      creep: creep.name,
      pos: packPos(new RoomPosition(25, 25, this.data.nextRoom)),
      opts: {
        range: 25,
        offRoad: true,
        softObstacles: this.colony.controller.pos
          .getAdjacentPositions(3)
          .map(pos => ({ pos })),
      },
    });
  }

  private shouldWander(): boolean {
    return cacheInHeap(this.colony?.roomName + '_shouldWander', () => {
      const possibleOutposts =
        (this.parent as OutpostsManagementProcess).data.candidates || [];

      for (const roomName of possibleOutposts) {
        if (!Memory.rooms[roomName]?.tick) return false;
      }

      return true;
    });
  }

  private getNextRoom(creep: Creep, lastRoom?: string): string | undefined {
    const possibleOutposts =
      (this.parent as OutpostsManagementProcess).data.candidates ?? [];

    const exits = Object.values(Game.map.describeExits(creep.room.name)).filter(
      roomName =>
        Game.map.getRoomLinearDistance(this.colony!.roomName, roomName) <=
        this.MAX_SCOUT_DISTANCE
    );

    let possibleRooms: string[] = [];

    for (const roomName of exits) {
      const isColonyRoom = roomName === this.colony!.roomName;

      // Avoid rooms out of range
      if (
        !this.shouldWander() &&
        !isColonyRoom &&
        !possibleOutposts.includes(roomName)
      ) {
        continue;
      }

      // If not scouted yet, scout this one
      if (!Memory.rooms[roomName]?.tick) {
        return roomName;
      }

      // Scouted previously, add to list
      possibleRooms.push(roomName);
    }

    if (!possibleRooms.length) return;

    // // Scout most stale one, giving colony room higher priority than recently scouted rooms
    // // This keeps scouts from just bouncing and will instead return to colony room and scout a new room
    // return _.min(
    //   possibleRooms,
    //   roomName =>
    //     Memory.rooms[roomName].tick! -
    //     (roomName === this.colony!.roomName ? 30 : 0)
    // );

    // Filter out the previous room unless this room is a dead end and it's the only option
    if (possibleRooms.length > 1) {
      possibleRooms = possibleRooms.filter(roomName => roomName !== lastRoom);
    }

    if (this.shouldWander()) {
      return _.min(possibleRooms, roomName => Memory.rooms[roomName]?.tick);
    } else {
      // Go to random room
      return _.sample(possibleRooms);
    }
  }
}
