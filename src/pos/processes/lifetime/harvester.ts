import { config } from 'config';
import { packPos, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { DropProcessData } from '../actions/drop';
import { HarvestProcessData } from '../actions/harvest';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeHarvesterProcessData extends LifetimeProcessData {
  /** Packed source ID */
  source: string;

  /** Packed source pos */
  sourcePos: string;
}

export class LifetimeHarvesterProcess extends LifetimeProcess {
  type: ProcessType = 'HARVESTER';
  data: LifetimeHarvesterProcessData | undefined;

  run() {
    if (!this.data) {
      this.complete = true;
      return;
    }

    const creep = this.creep();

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
        config.priority.MOVE,
        { creep: creep.name, pos: packPos(sourcePos), range: 1 }
      );
      return;
    }

    if (creep.store.getUsedCapacity() === 0) {
      this.fork<HarvestProcessData>(
        'HARVEST',
        this.name + '-HARVEST',
        config.priority.HARVEST,
        { creep: this.data.creep, source: this.data.source }
      );
    } else if (creep.store.getFreeCapacity() === 0) {
      this.fork<DropProcessData>(
        'DROP',
        this.name + '-DROP',
        config.priority.DROP,
        { creep: this.data.creep, type: RESOURCE_ENERGY }
      );
    }
  }
}
