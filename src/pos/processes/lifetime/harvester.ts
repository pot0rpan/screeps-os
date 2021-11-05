import { config } from 'config';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { DropProcessData } from '../actions/drop';
import { HarvestProcessData } from '../actions/harvest';
import { MoveProcessData } from '../actions/move';
import { TransferProcessData } from '../actions/transfer';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeHarvesterProcessData extends LifetimeProcessData {
  /** Packed source ID */
  source: string;

  /** Packed source pos */
  sourcePos: string;

  /** Packed container ID if available, false if not */
  container?: string | false;

  /** Packed link ID if available, false if not */
  link?: string | false;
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

    // Initialize container data on first tick
    if (this.data.container === undefined) {
      const container = this.colony?.sourceContainer(
        unpackId<Source>(this.data.source)
      );

      if (container instanceof StructureContainer) {
        this.data.container = packId(container.id);
      } else {
        this.data.container = false;
      }
    }

    // Initialize link data on first tick
    if (this.data.link === undefined) {
      const link = this.colony?.sourceLink(unpackId<Source>(this.data.source));
      this.data.link = link ? packId(link.id) : false;
    }

    // Move to source and stay there
    if (!creep.pos.isNearTo(sourcePos)) {
      // Go to container pos if it's open, otherwise just in range 1 of source
      const containerPos = this.data.container
        ? Game.getObjectById(unpackId<StructureContainer>(this.data.container))
            ?.pos
        : undefined;

      if (containerPos && !containerPos.lookFor(LOOK_CREEPS).length) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          config.priority.MOVE,
          {
            creep: creep.name,
            pos: packPos(containerPos),
            range: 0,
          }
        );
      } else {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          config.priority.MOVE,
          { creep: creep.name, pos: packPos(sourcePos), range: 1 }
        );
      }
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
      if (this.data.link) {
        this.fork<TransferProcessData>(
          'TRANSFER',
          this.name + '-TRANSFER',
          config.priority.TRANSFER,
          {
            creep: this.data.creep,
            target: this.data.link,
            type: RESOURCE_ENERGY,
          }
        );
      } else if (
        this.data.container &&
        Game.getObjectById(
          unpackId<StructureContainer>(this.data.container)
        )?.pos.isNearTo(creep)
      ) {
        this.fork<TransferProcessData>(
          'TRANSFER',
          this.name + '-TRANSFER',
          config.priority.TRANSFER,
          {
            creep: this.data.creep,
            target: this.data.container,
            type: RESOURCE_ENERGY,
          }
        );
      } else {
        this.fork<DropProcessData>(
          'DROP',
          this.name + '-DROP',
          config.priority.DROP,
          { creep: this.data.creep, type: RESOURCE_ENERGY }
        );
      }
    }
  }
}
