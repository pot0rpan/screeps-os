import { RoomIntel } from 'classes/RoomIntel';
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
    if (creep.room.name === this.data.nextRoom) {
      if (creep.room.name !== this.colony.roomName) {
        new RoomIntel(creep.room.name).scanToMemory();
      }
      delete this.data.nextRoom;
    }

    // Get next room to scout, or bounce on exit and check next tick
    if (!this.data.nextRoom) {
      this.data.nextRoom = this.getNextRoom(creep);

      if (!this.data.nextRoom) {
        return;
      }
    }

    creep.say(this.data.nextRoom);

    // Move to the room
    this.fork<MoveProcessData>('MOVE', this.name + '-MOVE', this.priority - 2, {
      creep: creep.name,
      pos: packPos(new RoomPosition(25, 25, this.data.nextRoom)),
      range: 24,
      offRoad: true,
    });
  }

  private getNextRoom(creep: Creep): string | undefined {
    const inRangeRooms =
      (this.parent as OutpostsManagementProcess).data.candidates ?? [];

    const exits = Object.values(Game.map.describeExits(creep.room.name));
    const possibleRooms: string[] = [];

    for (const roomName of exits) {
      const isColonyRoom = roomName === this.colony!.roomName;

      // Avoid rooms out of range
      if (!isColonyRoom && !inRangeRooms.includes(roomName)) {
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

    // Go to random room
    return _.sample(possibleRooms);
  }
}
