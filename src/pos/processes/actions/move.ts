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
  /** Range to pos */
  range: number;

  /** Ignore roads/swamps? */
  offRoad?: boolean;

  /** Avoid rooms that are known to be dangerous? */
  safe?: boolean;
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

    if (creep.pos.inRangeTo(targetPos, this.data.range)) {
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

    this.move(creep, targetPos, {
      range: this.data.range,
      offRoad: this.data.offRoad,
      allowHostile: !this.data.safe,
    });
  }

  move(creep: Creep, target: RoomPosition, opts: TravelToOptions): void {
    creep.travelTo(target, opts);
  }
}
