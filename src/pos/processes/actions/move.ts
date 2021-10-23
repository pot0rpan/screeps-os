import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackPos } from 'utils/packrat';
import { LifetimeProcess } from '../lifetime/Lifetime';

export interface MoveProcessData extends ProcessData {
  /** Creep's name */
  creep: string;

  /** Packed target pos */
  pos: string;

  /** Range to pos */
  range: number;
}

export class MoveProcess extends Process {
  type: ProcessType = 'MOVE';
  data: MoveProcessData | undefined;
  parent!: LifetimeProcess;

  run() {
    if (!this.data) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    const creep = Game.creeps[this.data.creep];

    if (!creep) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (creep.spawning) {
      return;
    }

    const targetPos = unpackPos(this.data.pos);

    if (creep.pos.inRangeTo(targetPos, this.data.range)) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    // Call validator on parent LifetimeProcess
    if (!this.parent.validateTask()) {
      creep.say('abort!');
      this.complete = true;
      this.resumeParent();
      return;
    }

    this.move(creep, targetPos);
  }

  move(creep: Creep, target: RoomPosition): void {
    if (!creep.fatigue) {
      creep.moveTo(target, { range: this.data!.range });
    }
  }
}
