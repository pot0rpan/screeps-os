import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackPos } from 'utils/packrat';
import { LifetimeProcess } from '../lifetime/Lifetime';
import { TravelToOptions } from 'utils/Traveler';

export interface MoveProcessData extends ProcessData {
  /** Creep's name */
  creep: string;

  /** Packed target pos */
  pos: string;

  // TODO: Put all of these in `ops: TravelToOptions`
  opts?: TravelToOptions;
}

export class MoveProcess extends Process<MoveProcessData> {
  type: ProcessType = 'MOVE';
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

    const targetPos = unpackPos(this.data.pos);

    if (creep.pos.inRangeTo(targetPos, this.data.opts?.range || 0)) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    // Call validator on parent LifetimeProcess
    if (!this.parent.validateTask('MOVE')) {
      creep.say('abort!');
      this.complete = true;
      this.resumeParent();
      return;
    }

    this.move(creep, targetPos, this.data.opts);
  }

  move(creep: Creep, target: RoomPosition, opts: TravelToOptions = {}): void {
    opts.returnData ||= {};
    creep.travelTo(target, opts);
    if (opts.returnData.pathfinderReturn?.incomplete) {
      this.complete = true;
      this.resumeParent();
    }
  }
}
