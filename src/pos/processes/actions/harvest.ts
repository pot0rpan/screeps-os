import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { unpackId } from 'utils/packrat';

export interface HarvestProcessData extends ProcessData {
  /** Creep name */
  creep: string;

  /** Packed source or mineral ID */
  source: string;

  /** If true, the process will never return */
  drop?: boolean;
}

export class HarvestProcess extends Process<HarvestProcessData> {
  type: ProcessType = 'HARVEST';

  run() {
    const creep = Game.creeps[this.data.creep];

    if (!creep) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (creep.store.getFreeCapacity() === 0) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    const source = Game.getObjectById(
      unpackId<Source | Mineral>(this.data.source)
    );

    if (!source || !creep.pos.isNearTo(source)) {
      this.complete = true;
      this.resumeParent();
      return;
    }

    if (
      (source instanceof Source && source.energy) ||
      (source instanceof Mineral && source.mineralAmount)
    ) {
      creep.harvest(source);

      if (
        !this.data.drop &&
        creep.store.getFreeCapacity() <
          creep.getActiveBodyparts(WORK) *
            (source instanceof Source ? HARVEST_POWER : HARVEST_MINERAL_POWER)
      ) {
        this.complete = true;
        this.resumeParent();
      } else if (source instanceof Mineral) {
        this.suspend = EXTRACTOR_COOLDOWN + 1;
      }
    } else {
      if (source instanceof Mineral) {
        this.complete = true;
        this.resumeParent();
      } else {
        this.suspend = source.ticksToRegeneration;
      }
    }
  }
}
