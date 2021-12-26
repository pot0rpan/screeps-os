import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { AttackProcessData } from '../actions/attack';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeAssassinProcessData extends LifetimeProcessData {
  /** Room name of outpost to defend */
  roomName: string;

  /** Packed hostile creep ID we're pursuing */
  target?: string;

  /** Packed hostile pos to invalidate MOVE process */
  targetPos?: string;
}

export class LifetimeAssassinProcess extends LifetimeProcess<LifetimeAssassinProcessData> {
  type: ProcessType = 'ASSASSIN';

  run() {
    const creep = this.creep();

    if (!creep || !this.colony) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    // Move to target room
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

    const hostile = creep.pos.findClosestByRange(creep.room.findHostiles());

    if (!hostile) {
      // TODO: Have assassins handle all outposts instead of only handling 1
      delete creep.room.memory.defcon;
      creep.suicide();
      creep.say('peace');
      return;
    }

    this.data.target = packId(hostile.id);
    this.data.targetPos = packPos(hostile.pos);

    // Pursue and attack

    if (creep.pos.isNearTo(hostile)) {
      creep.move(creep.pos.getDirectionTo(hostile));

      this.fork<AttackProcessData>(
        'ATTACK',
        this.name + '-ATTACK',
        this.priority - 2,
        { creep: creep.name, target: this.data.target }
      );
    } else {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        { creep: creep.name, pos: packPos(hostile.pos), range: 1 }
      );
    }
  }

  validateTask(taskType: ProcessType): boolean {
    if (this.creep()!.room.name !== this.data.roomName) {
      return true;
    }

    if (!this.data.target || !this.data.targetPos) return false;

    // In target room
    const hostile = Game.getObjectById(unpackId<Creep>(this.data.target));
    if (!hostile) return false;

    if (taskType === 'MOVE') {
      const targetPos = unpackPos(this.data.targetPos);
      // Check if creep moved
      if (!hostile.pos.isEqualTo(targetPos)) {
        return false;
      }
    }

    return true;
  }
}
