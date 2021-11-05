import { config } from 'config';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { DropProcessData } from '../actions/drop';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { TransferProcessData } from '../actions/transfer';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type PickupTarget = Resource | StructureContainer | StructureStorage; // Only take from storage when handling controller

type DropoffTarget =
  | StructureSpawn
  | StructureExtension
  | StructureContainer // Upgrade container only
  | StructureStorage;

export interface LifetimeTransporterProcessData extends LifetimeProcessData {
  state?: 'pickup' | 'dropoff';

  /** What is this transporter servicing? */
  targetType: 'source' | 'controller';

  /** Packed source ID if `targetType` is 'source */
  sourceId?: string;

  /** Packed `from` ID - Resource, Container, or Storage */
  from?: string;

  /** Packed `to` ID or pos (for dropping before storage) */
  to?: string;
  toType?: 'id' | 'pos';
}

export class LifetimeTransporterProcess extends LifetimeProcess {
  type: ProcessType = 'TRANSPORTER';
  data: LifetimeTransporterProcessData | undefined;

  run() {
    if (
      !this.data ||
      !this.colony ||
      (this.data.targetType === 'source' && !this.data.sourceId)
    ) {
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
    if (!this.data.state) this.data.state = 'pickup';

    // Switch state
    if (
      this.data.state === 'dropoff' &&
      creep.store.getUsedCapacity() < CARRY_CAPACITY
    ) {
      this.data.state = 'pickup';
      delete this.data.from;
      delete this.data.to;
      delete this.data.toType;
    } else if (
      this.data.state === 'pickup' &&
      creep.store.getFreeCapacity() < CARRY_CAPACITY
    ) {
      this.data.state = 'dropoff';
      delete this.data.from;
      delete this.data.to;
      delete this.data.toType;
    }

    // Handle states
    if (this.data.state === 'pickup') {
      if (!this.data.from) {
        const fromId = this.findFrom()?.id;
        this.data.from = fromId ? packId(fromId) : undefined;
      }

      if (!this.data.from) {
        creep.say('...');
        this.suspend = config.ticks.TRANSPORTER;
        return;
      }

      const from = Game.getObjectById(unpackId<PickupTarget>(this.data.from));

      if (!from) {
        creep.say('no from');
        delete this.data.from;
        return;
      }

      if (creep.pos.getRangeTo(from) > 1) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-move',
          config.priority.MOVE,
          {
            creep: creep.name,
            pos: packPos(from.pos),
            range: 1,
          }
        );
      } else {
        if (from instanceof Resource) {
          // Pickup
          this.fork<PickupProcessData>(
            'PICKUP',
            this.name + '-pickup',
            config.priority.PICKUP,
            { creep: creep.name, id: packId(from.id) }
          );
        } else {
          // Withdraw
          this.fork<WithdrawProcessData>(
            'WITHDRAW',
            this.name + '-withdraw',
            config.priority.WITHDRAW,
            {
              creep: creep.name,
              target: packId(from.id),
              type: RESOURCE_ENERGY,
            }
          );
        }
      }
    } else {
      if (!this.data.to) {
        const to = this.findTo();
        if (to) {
          if (to instanceof RoomPosition) {
            this.data.to = packPos(to);
            this.data.toType = 'pos';
          } else {
            this.data.to = packId(to.id);
            this.data.toType = 'id';
          }
        }
      }

      if (!this.data.to) {
        creep.say('...');
        this.suspend = config.ticks.TRANSPORTER;
        return;
      }

      const to =
        this.data.toType === 'id'
          ? Game.getObjectById(unpackId<DropoffTarget>(this.data.to))
          : unpackPos(this.data.to);

      if (
        !to ||
        (!(to instanceof RoomPosition) &&
          to.store.getFreeCapacity(RESOURCE_ENERGY) <= 0)
      ) {
        delete this.data.to;
        return;
      }

      // const range = to instanceof RoomPosition ? 0 : 1;

      if (!creep.pos.isNearTo(to)) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-move',
          config.priority.MOVE,
          {
            creep: creep.name,
            pos: packPos(to instanceof RoomPosition ? to : to.pos),
            range: 1,
          }
        );
      } else {
        if (to instanceof RoomPosition) {
          // Drop
          this.fork<DropProcessData>(
            'DROP',
            this.name + '-drop',
            config.priority.DROP,
            { creep: creep.name, type: RESOURCE_ENERGY }
          );
        } else {
          // Transfer
          this.fork<TransferProcessData>(
            'TRANSFER',
            this.name + '-transfer',
            config.priority.TRANSFER,
            {
              creep: creep.name,
              target: this.data.to,
              type: RESOURCE_ENERGY,
            }
          );
        }
      }
    }
  }

  validateTask() {
    if (this.data!.state === 'pickup') {
      const target = Game.getObjectById<Id<PickupTarget>>(
        unpackId(this.data!.from!)
      );
      if (!target) return false;
      if (
        target instanceof StructureContainer &&
        target.store.getUsedCapacity(RESOURCE_ENERGY) < CARRY_CAPACITY
      ) {
        return false;
      }
    } else if (this.data!.toType === 'id') {
      const target = Game.getObjectById<Id<DropoffTarget>>(
        unpackId(this.data!.to!)
      );
      if (!target) return false;
      if (target.store.getFreeCapacity(RESOURCE_ENERGY) === 0) {
        return false;
      }
    }

    return true;
  }

  private findFrom(): PickupTarget | undefined {
    switch (this.data!.targetType) {
      case 'source':
        return this.findSourceFrom();
      case 'controller':
        return this.findControllerFrom();
    }
  }

  private findSourceFrom(): StructureContainer | Resource | undefined {
    const source = Game.getObjectById(unpackId<Source>(this.data!.sourceId!));
    if (!source) return;

    const container = this.colony!.sourceContainer(source.id);

    if (
      container instanceof StructureContainer &&
      container.store.getUsedCapacity() > this.creep()!.store.getFreeCapacity()
    ) {
      return container;
    }

    const dropped = source.pos.findInRange(FIND_DROPPED_RESOURCES, 1, {
      filter: res => res.amount > this.creep()!.store.getFreeCapacity(),
    });

    if (dropped.length) {
      return _.max(dropped, 'amount');
    }

    return;
  }

  /** Storage or resource dropped on storage plan pos */
  private findControllerFrom(): StructureStorage | Resource | undefined {
    const storage = this.colony?.storage;

    if (storage instanceof StructureStorage) return storage;

    if (!storage) return;

    return storage.findInRange(FIND_DROPPED_RESOURCES, 1)[0];
  }

  private findTo(): DropoffTarget | RoomPosition | undefined {
    switch (this.data!.targetType) {
      case 'source':
        return this.findSourceTo();
      case 'controller':
        return this.findControllerTo();
    }
  }

  private findSourceTo():
    | StructureStorage
    | StructureExtension
    | StructureSpawn
    | RoomPosition
    | undefined {
    let target:
      | StructureStorage
      | StructureExtension
      | StructureSpawn
      | RoomPosition
      | undefined;

    const storage = this.colony!.storage;

    if (storage instanceof StructureStorage) {
      target = storage;
    } else {
      // If we don't have storage, we don't have other creeps to fill spawn/extensions either
      target = this.colony!.extensions.find(
        ext => ext.store.getFreeCapacity(RESOURCE_ENERGY) > 0
      );

      if (!target) {
        target = this.colony!.spawns.find(
          spawn => spawn.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        );
      }
    }

    if (target) return target;

    return storage;
  }

  private findControllerTo(): StructureContainer | RoomPosition | undefined {
    const container = this.colony?.controllerContainer;
    if (
      container instanceof StructureContainer &&
      container.store.getFreeCapacity(RESOURCE_ENERGY) <
        this.creep()!.store.getUsedCapacity(RESOURCE_ENERGY)
    ) {
      return undefined;
    }
    return container;
  }
}
