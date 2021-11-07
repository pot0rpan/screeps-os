import { config } from 'config';
import { packId, packPos, unpackId } from 'utils/packrat';
import { isDamaged } from 'utils/structure';
import { ProcessType } from '..';
import { BuildProcessData } from '../actions/build';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { RepairProcessData } from '../actions/repair';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type FillupTarget = Resource<RESOURCE_ENERGY> | StructureStorage;

type WorkTarget = ConstructionSite | AnyStructure;

export interface LifetimeBuilderProcessData extends LifetimeProcessData {
  state?: 'fillup' | 'work';

  /** Packed ID of target depending on state
   * - `fillup`: dropped resource or storage
   * - `work`: construction site or repairable structure
   */
  target?: string;
}

export class LifetimeBuilderProcess extends LifetimeProcess<LifetimeBuilderProcessData> {
  type: ProcessType = 'BUILDER';

  run() {
    if (!this.colony) {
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

    // Initialize state
    if (!this.data.state) this.data.state = 'fillup';

    // Switch state
    if (
      this.data.state === 'fillup' &&
      creep.store.getFreeCapacity(RESOURCE_ENERGY) < CARRY_CAPACITY
    ) {
      this.data.state = 'work';
      delete this.data.target;
    } else if (
      this.data.state === 'work' &&
      creep.store.getUsedCapacity(RESOURCE_ENERGY) === 0
    ) {
      this.data.state = 'fillup';
      delete this.data.target;
    }

    // Find new targets
    if (!this.data.target) {
      const target =
        this.data.state === 'fillup'
          ? this.findFillupTarget()
          : this.findWorkTarget();

      if (target) this.data.target = packId(target.id);
    }

    if (!this.data.target) {
      creep.say('...');
      return;
    }

    // Execute on targets
    const target = Game.getObjectById(
      unpackId<FillupTarget | WorkTarget>(this.data.target)
    );

    if (!target) {
      delete this.data.target;
      return;
    }

    const range = this.data.state === 'fillup' ? 1 : 3;

    if (creep.pos.getRangeTo(target) > range) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '_MOVE',
        config.priority.MOVE,
        { creep: creep.name, pos: packPos(target.pos), range }
      );
      return;
    }

    if (this.data.state === 'fillup') {
      if (target instanceof Resource) {
        this.fork<PickupProcessData>(
          'PICKUP',
          this.name + '_PICKUP',
          config.priority.PICKUP,
          { creep: creep.name, id: this.data.target }
        );
      } else {
        this.fork<WithdrawProcessData>(
          'WITHDRAW',
          this.name + '_WITHDRAW',
          config.priority.WITHDRAW,
          {
            creep: creep.name,
            target: packId(target.id),
            type: RESOURCE_ENERGY,
          }
        );
      }
    } else {
      if (target instanceof ConstructionSite) {
        this.fork<BuildProcessData>(
          'BUILD',
          this.name + '_BUILD',
          config.priority.BUILD,
          { creep: creep.name, target: this.data.target }
        );
      } else {
        this.fork<RepairProcessData>(
          'REPAIR',
          this.name + '_REPAIR',
          config.priority.REPAIR,
          { creep: creep.name, target: this.data.target }
        );
      }
    }
  }

  validateTask() {
    if (this.data.state === 'fillup') {
      const target = Game.getObjectById(
        unpackId<FillupTarget>(this.data.target!)
      );

      if (!target) return false;

      if (
        (target instanceof Resource
          ? target.amount
          : target.store.getUsedCapacity(RESOURCE_ENERGY)) < CARRY_CAPACITY
      ) {
        return false;
      }
    } else {
      const target = Game.getObjectById(
        unpackId<WorkTarget>(this.data.target!)
      );
      if (!target) return false;
      if (target instanceof Structure && !isDamaged(target)) {
        return false;
      }
    }

    return true;
  }

  findFillupTarget(): FillupTarget | undefined {
    const storage = this.colony!.storage;

    if (storage instanceof StructureStorage) {
      if (storage.store.getUsedCapacity(RESOURCE_ENERGY) > CARRY_CAPACITY) {
        return storage;
      }
    } else if (storage instanceof RoomPosition) {
      const dropped = storage
        .findInRange(FIND_DROPPED_RESOURCES, 1)
        .find(
          res =>
            res.resourceType === RESOURCE_ENERGY && res.amount > CARRY_CAPACITY
        ) as Resource<RESOURCE_ENERGY> | undefined;

      if (dropped) return dropped;
    }

    return;
  }

  findWorkTarget(): WorkTarget | undefined {
    const sites = this.colony!.constructionSites;
    if (sites.length) {
      return _.max(sites, 'progress');
    }

    // Ignore ramparts, masons repair those separately
    const repairs = this.room()!.find(FIND_STRUCTURES, {
      filter: struct =>
        isDamaged(struct) && struct.structureType !== STRUCTURE_RAMPART,
    });
    if (repairs.length) {
      return _.min(repairs, 'hits');
    }

    return;
  }
}
