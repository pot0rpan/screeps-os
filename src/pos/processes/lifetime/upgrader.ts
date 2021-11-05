import { config } from 'config';
import { packId, packPos, unpackId } from 'utils/packrat';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { UpgradeProcessData } from '../actions/upgrade';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type FillupTarget =
  | StructureLink
  | StructureContainer
  | Resource<RESOURCE_ENERGY>;

type WorkTarget = StructureController;

export interface LifetimeUpgraderProcessData extends LifetimeProcessData {
  state?: 'fillup' | 'work';

  /** Packed ID of target depending on state
   * - `fillup`: dropped resource, container, or link
   * - `work`: controller
   */
  target?: string;
}

export class LifetimeUpgraderProcess extends LifetimeProcess {
  type: ProcessType = 'UPGRADER';
  data: LifetimeUpgraderProcessData | undefined;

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
            target: this.data.target,
            type: RESOURCE_ENERGY,
          }
        );
      }
    } else {
      this.fork<UpgradeProcessData>(
        'UPGRADE',
        this.name + '_UPGRADE',
        config.priority.UPGRADE,
        { creep: creep.name, target: this.data.target }
      );
    }
  }

  findFillupTarget(): FillupTarget | undefined {
    if (this.colony!.controllerLink) {
      return this.colony!.controllerLink;
    }

    const container = this.colony!.controllerContainer;

    if (container instanceof StructureContainer) {
      return container;
    }

    if (container instanceof RoomPosition) {
      const dropped = container
        .findInRange(FIND_DROPPED_RESOURCES, 1)
        .find(
          res =>
            res.resourceType === RESOURCE_ENERGY && res.amount > CARRY_CAPACITY
        ) as Resource<RESOURCE_ENERGY> | undefined;

      if (dropped) {
        return dropped;
      }
    }

    return;
  }

  findWorkTarget(): WorkTarget | undefined {
    return this.room()?.controller;
  }
}
