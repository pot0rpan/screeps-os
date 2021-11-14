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
    if (!this.colony) {
      this.complete = true;
      return;
    }

    const creep = this.creep();

    if (!creep) {
      this.complete = true;
      return;
    }

    if (creep.spawning) {
      return;
    }

    if (creep.pos.roomName !== this.data.roomName) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(new RoomPosition(25, 25, this.data.roomName)),
          range: 20,
        }
      );
      return;
    }

    if (!creep.pos.isNearTo(creep.room.controller!)) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(creep.room.controller!.pos),
          range: 1,
        }
      );
      return;
    }

    this.fork<ReserveProcessData>(
      'RESERVE',
      this.name + '-RESERVE',
      this.priority - 2,
      { creep: creep.name, controller: packId(creep.room.controller!.id) }
    );
  }
}
