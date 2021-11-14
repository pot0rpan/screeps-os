import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { AttackProcessData } from '../actions/attack';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeDefenderProcessData extends LifetimeProcessData {
  /** Packed target rampart pos if available, otherwise hostile creep pos */
  targetPos?: string;

  /** Is targetPos a rampart or the creep's pos? */
  posType?: 'creep' | 'rampart';

  /** Packed hostile creep ID we're pursuing */
  target?: string;
}

export class LifetimeDefenderProcess extends LifetimeProcess<LifetimeDefenderProcessData> {
  type: ProcessType = 'DEFENDER';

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

    const hostile = creep.pos.findClosestByRange(
      this.colony.room.findDangerousHostiles()
    );

    if (!hostile) return;

    this.data.target = packId(hostile.id);

    const closestRampart = creep.pos.findClosestWalkableRampart(this.colony, [
      creep.name,
    ]);

    if (closestRampart) {
      this.data.targetPos = packPos(closestRampart.pos);
      this.data.posType = 'rampart';

      if (creep.pos.isEqualTo(closestRampart.pos)) {
        if (creep.pos.isNearTo(hostile)) {
          this.fork<AttackProcessData>(
            'ATTACK',
            this.name + '-ATTACK',
            this.priority - 2,
            { creep: creep.name, target: packId(hostile.id) }
          );
        }
      } else {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          { creep: creep.name, pos: packPos(closestRampart.pos), range: 0 }
        );
      }

      return;
    }

    // No ramparts, just pursue and attack
    this.data.targetPos = packPos(hostile.pos);
    this.data.posType = 'creep';

    if (creep.pos.isNearTo(hostile)) {
      creep.move(creep.pos.getDirectionTo(hostile));

      this.fork<AttackProcessData>(
        'ATTACK',
        this.name + '-ATTACK',
        this.priority - 2,
        { creep: creep.name, target: packId(hostile.id) }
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
    const hostile = Game.getObjectById(unpackId<Creep>(this.data.target!));
    if (!hostile) return false;

    if (taskType === 'MOVE') {
      const targetPos = unpackPos(this.data.targetPos!);

      if (this.data.posType === 'creep') {
        // Check if creep moved
        if (!hostile.pos.isEqualTo(targetPos)) {
          return false;
        }
      } else if (this.data.posType === 'rampart') {
        // Make sure rampart still exists
        if (
          !targetPos
            .lookFor(LOOK_STRUCTURES)
            .find(struct => struct.structureType === STRUCTURE_RAMPART)
        ) {
          return false;
        }

        // Make sure it's still available
        if (
          targetPos
            .lookFor(LOOK_CREEPS)
            .find(creep => creep.name !== this.data.creep)
        ) {
          return false;
        }
      }
    }

    return true;
  }
}
