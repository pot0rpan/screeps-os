import { RoomIntel } from 'classes/RoomIntel';
import { TravelTracker } from 'classes/TravelTracker';
import { packId, packPos } from 'utils/packrat';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { ReserveProcessData } from '../actions/reserve';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeReserverProcessData extends LifetimeProcessData {
  /** Target room name */
  roomName: string;
}

export class LifetimeReserverProcess extends LifetimeProcess<LifetimeReserverProcessData> {
  type: ProcessType = 'RESERVER';

  run() {
    const creep = this.creep();

    if (!this.colony || !creep) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) return;

    //? Check ticksToLive so we don't try to move back in place once our replacement takes our place
    if (creep.ticksToLive! < 50) {
      creep.suicide();
      return;
    }

    const intel = new RoomIntel(this.data.roomName);

    if (
      creep.pos.roomName !== this.data.roomName ||
      !creep.pos.isNearTo(intel.controller!.pos)
    ) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(intel.controller!.pos),
          opts: { range: 1, allowHostile: false },
        }
      );
      return;
    }

    if (creep.room.controller!.sign?.username !== Memory.username) {
      creep.signController(creep.room.controller!, '🍳');
    }

    TravelTracker.creepReachedDestination(creep);

    this.fork<ReserveProcessData>(
      'RESERVE',
      this.name + '-RESERVE',
      this.priority - 2,
      { creep: creep.name, controller: packId(creep.room.controller!.id) }
    );
  }
}
