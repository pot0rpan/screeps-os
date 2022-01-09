import { healNearbyFriendlies, pursueAttack } from 'utils/combat';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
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

    // Retreat if needed, mostly for very low RCL
    if (!creep.getActiveBodyparts(ATTACK)) {
      creep.say('AHHHH');
      creep.travelToRoom(this.colony.roomName);
      if (creep.getActiveBodyparts(HEAL)) {
        creep.heal(creep);
      }
      return;
    }

    if (
      creep.room.name === this.colony.roomName &&
      creep.hits < creep.hitsMax
    ) {
      creep.say('🤕');
      creep.heal(creep);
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
          opts: { range: 20 },
        }
      );
      return;
    }

    const hostile = creep.pos.findClosestByRange(creep.room.findHostiles());

    if (!hostile) {
      // TODO: Have assassins handle all outposts instead of only handling 1
      delete creep.room.memory.defcon;

      const injuredFriendly = creep.pos.findClosestByRange(FIND_MY_CREEPS, {
        filter: crp => crp.name !== creep.name && crp.hits < crp.hitsMax,
      });

      if (injuredFriendly) {
        if (creep.pos.isNearTo(injuredFriendly)) {
          creep.heal(injuredFriendly);
        } else {
          creep.travelTo(injuredFriendly, { range: 1 });
        }
      } else {
        creep.say('peace');
        creep.suicide();
      }
      return;
    }

    this.data.target = packId(hostile.id);
    this.data.targetPos = packPos(hostile.pos);

    if (!pursueAttack(creep, hostile)) {
      if (creep.pos.inRangeTo(hostile, 3)) {
        creep.heal(creep);
      } else {
        healNearbyFriendlies(creep);
      }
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
