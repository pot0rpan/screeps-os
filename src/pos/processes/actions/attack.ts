import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';
import { LifetimeProcess } from '../lifetime/Lifetime';

export interface AttackProcessData extends ProcessData {
  /** Creep's name */
  creep: string;

  /** Packed target ID */
  target: string;
}

export class AttackProcess extends Process<AttackProcessData> {
  type: ProcessType = 'ATTACK';
  parent!: LifetimeProcess;

  run() {
    const creep = Game.creeps[this.data.creep];

    if (!creep) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (creep.spawning) {
      return;
    }

    const target = Game.getObjectById(
      unpackId<AnyCreep | Structure>(this.data.target)
    );

    // Call validator on parent LifetimeProcess
    if (
      !target ||
      !creep.pos.isNearTo(target) ||
      !this.parent.validateTask('ATTACK')
    ) {
      creep.say('abort!');
      this.complete = true;
      this.resumeParent();
      return;
    }

    creep.attack(target);
  }
}
