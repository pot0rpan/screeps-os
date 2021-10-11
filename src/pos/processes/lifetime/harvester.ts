import { Process } from 'pos/Process';
import { packId, packPos, unpackPos } from 'utils/packrat';
import { ProcessData, ProcessType } from '..';
import { DropProcessData } from '../actions/drop';
import { HarvestProcessData } from '../actions/harvest';
import { MoveProcessData } from '../actions/move';

export interface LifetimeHarvesterProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed source ID */
  source: string;

  /** Packed source pos */
  sourcePos: string;
}

export class LifetimeHarvesterProcess extends Process {
  type: ProcessType = 'HARVESTER';
  data: LifetimeHarvesterProcessData | undefined;

  run() {
    if (!this.data) {
      this.complete = true;
      return;
    }

    const creep = Game.creeps[this.data.creep];

    if (!creep) {
      this.complete = true;
      return;
    }

    if (creep.spawning) {
      return;
    }

    const sourcePos = unpackPos(this.data.sourcePos);

    // Move to source and stay there
    if (!creep.pos.isNearTo(sourcePos)) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-move',
        this.priority - 2,
        { creep: creep.name, pos: packPos(sourcePos), range: 1 }
      );
      return;
    }

    if (creep.store.getUsedCapacity() === 0) {
      this.fork<HarvestProcessData>(
        'HARVEST',
        this.name + '-HARVEST',
        this.priority - 2,
        { creep: this.data.creep, source: this.data.source }
      );
    } else if (creep.store.getFreeCapacity() === 0) {
      this.fork<DropProcessData>(
        'DROP',
        this.name + '-DROP',
        this.priority - 2,
        { creep: this.data.creep, type: RESOURCE_ENERGY }
      );
    }
  }
}
