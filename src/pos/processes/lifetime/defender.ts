import { packId, packPos } from 'utils/packrat';
import { ProcessType } from '..';
import { AttackProcessData } from '../actions/attack';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeDefenderProcessData extends LifetimeProcessData {
  /** Packed target rampart pos if available, otherwise hostile creep pos */
  targetPos?: string;

  /** Packed hostile creep ID we're pursuing */
  target?: string;
}

export class LifetimeDefenderProcess extends LifetimeProcess<LifetimeDefenderProcessData> {
  type: ProcessType = 'DEFENDER';

  run() {
    const creep = this.creep();

    if (!creep || !this.colony) {
      this.complete = true;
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
}
