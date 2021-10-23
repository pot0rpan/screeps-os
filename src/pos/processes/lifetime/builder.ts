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

export class LifetimeBuilderProcess extends LifetimeProcess {
  type: ProcessType = 'BUILDER';
  data: LifetimeBuilderProcessData | undefined;

  run() {
    if (!this.data || !this.colony) {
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
      creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0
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
    if (this.data!.state === 'fillup') {
      const target = Game.getObjectById(
        unpackId<FillupTarget>(this.data!.target!)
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
        unpackId<WorkTarget>(this.data!.target!)
      );
      if (!target) return false;
      if (target instanceof Structure && !isDamaged(target)) {
        return false;
      }
    }

    return true;
  }

  findFillupTarget(): FillupTarget | undefined {
    const dropped = this.room()
      ?.findDroppedResources(RESOURCE_ENERGY)
      .filter(res => res.amount > CARRY_CAPACITY);

    if (dropped?.length) {
      // Closest dropped resource
      const creep = this.creep()!;
      return _.min(dropped, d => d.pos.getRangeTo(creep));
    }

    return (this.colony?.storage?.store.getUsedCapacity(RESOURCE_ENERGY) ?? 0) >
      CARRY_CAPACITY
      ? this.colony!.storage
      : undefined;
  }

  findWorkTarget(): WorkTarget | undefined {
    const sites = this.colony!.constructionSites;
    if (sites.length) {
      return _.max(sites, 'progress');
    }

    const repairs = this.room()!.find(FIND_STRUCTURES, { filter: isDamaged });
    if (repairs.length) {
      return _.min(repairs, 'hits');
    }

    return;
  }
}
