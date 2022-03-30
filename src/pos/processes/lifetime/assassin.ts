import { RoomIntel } from 'classes/RoomIntel';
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

  state?: 'attack' | 'retreat';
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

    if (!this.data.state) {
      this.data.state = 'attack';
    }

    if (this.data.state === 'attack' && !creep.getActiveBodyparts(ATTACK)) {
      if (!creep.getActiveBodyparts(HEAL) && !this.colony.towers.length) {
        creep.suicide();
      }
      this.data.state = 'retreat';
    } else if (this.data.state === 'retreat' && creep.hits === creep.hitsMax) {
      this.data.state = 'attack';
    }

    // Retreat to heal if needed
    if (this.data.state === 'retreat') {
      creep.travelToRoom(this.colony.roomName);

      if (creep.room.name === this.colony.roomName) {
        creep.say('🤕', true);
      } else {
        creep.say('😨', true);
      }

      if (creep.getActiveBodyparts(HEAL)) {
        creep.heal(creep);
      }

      return;
    }

    // Attack state if we reach this point

    // Move to target room
    if (creep.pos.roomName !== this.data.roomName) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(new RoomPosition(25, 25, this.data.roomName)),
          opts: { range: 23 },
        }
      );
      return;
    }

    const hostile = creep.pos.findClosestByRange(creep.room.findHostiles());

    if (!hostile) {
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
        for (const outpost of this.colony.outpostNames) {
          if (Memory.rooms[outpost]?.defcon?.level) {
            this.data.roomName = outpost;
            break;
          }
        }

        // Heal self, then wait for next outpost that comes under attack
        if (creep.hits < creep.hitsMax && creep.getActiveBodyparts(HEAL)) {
          creep.heal(creep);
        } else {
          // Don't block roads or sources, move randomly until in a good spot
          if (
            creep.pos
              .lookFor(LOOK_STRUCTURES)
              .find(struct => struct.structureType === STRUCTURE_ROAD) ||
            new RoomIntel(creep.room.name).sources.find(source =>
              creep.pos.isNearTo(source.pos)
            )
          ) {
            creep.move(Math.ceil(Math.random() * 8) as DirectionConstant);
          } else {
            this.suspend = 20;
          }
        }
      }
      return;
    }

    this.data.target = packId(hostile.id);
    this.data.targetPos = packPos(hostile.pos);

    if (!pursueAttack(creep, hostile, { maxRooms: 1 })) {
      if (creep.pos.inRangeTo(hostile, 3)) {
        if (creep.getActiveBodyparts(RANGED_ATTACK)) {
          creep.rangedAttack(hostile);
        }
        creep.heal(creep);
      } else {
        healNearbyFriendlies(creep);
      }
    } else {
      // Attacked, let's also ranged attack
      if (
        creep.pos.inRangeTo(hostile, 3) &&
        creep.getActiveBodyparts(RANGED_ATTACK)
      ) {
        creep.rangedAttack(hostile);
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
