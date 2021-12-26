import { packPos, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { HarvestProcessData } from '../actions/harvest';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeMineralHarvesterProcessData
  extends LifetimeProcessData {
  /** Packed source ID */
  mineral: string;

  /** Packed container pos */
  containerPos: string;
}

export class LifetimeMineralHarvesterProcess extends LifetimeProcess<LifetimeMineralHarvesterProcessData> {
  type: ProcessType = 'MINERAL_HARVESTER';

  run() {
    const creep = this.creep();

    if (!creep || !this.data.mineral || !this.data.containerPos) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    const containerPos = unpackPos(this.data.containerPos);

    // Move to source and stay there
    if (!creep.pos.isEqualTo(containerPos)) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(containerPos),
          opts: { range: 0 },
        }
      );

      return;
    }

    this.fork<HarvestProcessData>(
      'HARVEST',
      this.name + '-HARVEST',
      this.priority - 2,
      { creep: this.data.creep, source: this.data.mineral, drop: true }
    );
  }
}
