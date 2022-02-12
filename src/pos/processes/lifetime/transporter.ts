import { config } from 'config';
import { cacheForTicks } from 'utils/cache';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { getAnyStoreResource } from 'utils/store';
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
  | StructureStorage
  | StructureTerminal
  | StructureTower;

export interface LifetimeTransporterProcessData extends LifetimeProcessData {
  state?: 'pickup' | 'dropoff';

  /** What is this transporter servicing? */
  targetType: 'source' | 'controller';

  /** Packed source or mineral ID if `targetType` is 'source */
  sourceId?: string;

  /** Packed `from` ID - Resource, Container, or Storage */
  from?: string;

  /** Packed `to` ID or pos (for dropping before storage) */
  to?: string;
  toType?: 'id' | 'pos';

  /** Resource type we're working with */
  resType?: ResourceConstant;
}

export class LifetimeTransporterProcess extends LifetimeProcess<LifetimeTransporterProcessData> {
  type: ProcessType = 'TRANSPORTER';

  run() {
    const creep = this.creep();

    if (
      !this.colony ||
      !creep ||
      (this.data.targetType === 'source' && !this.data.sourceId)
    ) {
      this.complete = true;
      this.handleCreepDeath();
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
      creep.store.getUsedCapacity() <
        (creep.store.getCapacity() === CARRY_CAPACITY
          ? 1
          : Math.min(CARRY_CAPACITY, creep.store.getCapacity() * 0.8))
    ) {
      this.data.state = 'pickup';
      delete this.data.from;
      delete this.data.to;
      delete this.data.toType;
      delete this.data.resType;
    } else if (
      this.data.state === 'pickup' &&
      creep.store.getFreeCapacity() <
        (creep.store.getCapacity() === CARRY_CAPACITY
          ? 1
          : Math.min(CARRY_CAPACITY, creep.store.getCapacity() * 0.8))
    ) {
      this.data.state = 'dropoff';
      delete this.data.from;
      delete this.data.to;
      delete this.data.toType;
      delete this.data.resType;
    }

    // Handle states
    if (this.data.state === 'pickup') {
      if (!this.data.from) {
        const from = this.findFrom();
        if (from) {
          // TODO: Improve this
          // Don't go pickup if creep won't make it back before expiring
          if (
            from.obj.pos.roomName !== creep.room.name &&
            (creep.ticksToLive || Infinity) < 50
          ) {
            creep.say('too far');
            creep.suicide();
          }

          this.data.from = packId(from.obj.id);
          this.data.resType = from.resType;
        } else if (this.data.targetType === 'source' && this.data.sourceId) {
          const source = Game.getObjectById(
            unpackId<Source>(this.data.sourceId)
          );

          if (source && !creep.pos.inRangeTo(source, 3)) {
            this.fork<MoveProcessData>(
              'MOVE',
              this.name + '-move',
              this.priority - 2,
              {
                creep: creep.name,
                pos: packPos(source.pos),
                opts: {
                  range: 2,
                  allowHostile: false,
                  offRoad: creep.store.getUsedCapacity() === 0,
                  softObstacles: this.colony.controller.pos
                    .getAdjacentPositions(3)
                    .map(pos => ({ pos })),
                },
              }
            );
            return;
          }
        }
      }

      if (!this.data.from) {
        creep.say('🚬');
        this.suspend = config.ticks.TRANSPORTER || false;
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
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(from.pos),
            opts: {
              range: 1,
              allowHostile: false,
              offRoad: creep.store.getUsedCapacity() === 0,
              softObstacles: this.getSoftObstacles().map(pos => ({ pos })),
            },
          }
        );
      } else {
        if (from instanceof Resource) {
          // Pickup
          this.fork<PickupProcessData>(
            'PICKUP',
            this.name + '-pickup',
            this.priority - 2,
            { creep: creep.name, id: packId(from.id) }
          );
        } else {
          // Withdraw
          this.fork<WithdrawProcessData>(
            'WITHDRAW',
            this.name + '-withdraw',
            this.priority - 2,
            {
              creep: creep.name,
              target: packId(from.id),
              type: this.data.resType || RESOURCE_ENERGY,
            }
          );
        }

        // We pickup or withdraw as much as we can, so delete `from` target
        delete this.data.from;
      }
    } else {
      if (!this.data.to) {
        const to = this.findTo();
        if (to) {
          this.data.resType = to.resType;
          if (to.obj instanceof RoomPosition) {
            this.data.to = packPos(to.obj);
            this.data.toType = 'pos';
          } else {
            this.data.to = packId(to.obj.id);
            this.data.toType = 'id';
          }
        }
      }

      if (!this.data.to) {
        creep.say('🚬');
        this.suspend = config.ticks.TRANSPORTER || false;
        return;
      }

      const to =
        this.data.toType === 'id'
          ? Game.getObjectById(unpackId<DropoffTarget>(this.data.to))
          : unpackPos(this.data.to);

      if (
        !to ||
        (!(to instanceof RoomPosition) &&
          (to.store.getFreeCapacity(this.data.resType || RESOURCE_ENERGY) ||
            0) <= 0)
      ) {
        delete this.data.to;
        return;
      }

      // const range = to instanceof RoomPosition ? 0 : 1;

      if (!creep.pos.isNearTo(to)) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-move',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(to instanceof RoomPosition ? to : to.pos),
            opts: {
              range: 1,
              allowHostile: false,
              softObstacles: this.getSoftObstacles().map(pos => ({ pos })),
            },
          }
        );
      } else {
        if (to instanceof RoomPosition) {
          // Drop
          this.fork<DropProcessData>(
            'DROP',
            this.name + '-drop',
            this.priority - 2,
            { creep: creep.name, type: this.data.resType || RESOURCE_ENERGY }
          );
        } else {
          // Transfer
          this.fork<TransferProcessData>(
            'TRANSFER',
            this.name + '-transfer',
            this.priority - 2,
            {
              creep: creep.name,
              target: this.data.to,
              type: this.data.resType || RESOURCE_ENERGY,
            }
          );
        }

        // We drop or transfer as much as we can, so delete `to` target
        delete this.data.to;
      }
    }
  }

  private getSoftObstacles(): RoomPosition[] {
    return cacheForTicks(
      this.colony!.roomName + '_transporter_softObstacles',
      20,
      () => {
        let softObstacles: RoomPosition[] =
          this.colony!.controller.pos.getAdjacentPositions(3);

        if (this.data.targetType === 'source') {
          const source = Game.getObjectById(
            unpackId<Source>(this.data.sourceId!)
          );
          if (source) {
            softObstacles = softObstacles.concat(
              source.pos.getAdjacentPositions()
            );
          }
        }

        for (const name of this.colony!.census.get().MINERAL_HARVESTER) {
          const mineralHarvester = Game.creeps[name];
          if (mineralHarvester) {
            softObstacles.push(mineralHarvester.pos);
          }
        }

        return softObstacles;
      }
    );
  }

  validateTask() {
    if (this.data.state === 'pickup' && this.data.from) {
      const target = Game.getObjectById<Id<PickupTarget>>(
        unpackId(this.data.from!)
      );
      if (!target) return false;
      if (
        target instanceof StructureContainer &&
        !target.store.getUsedCapacity(this.data.resType || RESOURCE_ENERGY)
      ) {
        return false;
      }
    } else if (this.data.toType === 'id') {
      const target = Game.getObjectById<Id<DropoffTarget>>(
        unpackId(this.data.to!)
      );
      if (!target) return false;
      if (
        target.store.getFreeCapacity(this.data.resType || RESOURCE_ENERGY) === 0
      ) {
        return false;
      }
    }

    return true;
  }

  private findFrom():
    | { obj: PickupTarget; resType: ResourceConstant }
    | undefined {
    switch (this.data.targetType) {
      case 'source':
        return this.findSourceFrom();
      case 'controller':
        return this.findControllerFrom();
    }
  }

  private findSourceFrom():
    | { obj: StructureContainer | Resource; resType: ResourceConstant }
    | undefined {
    const source = Game.getObjectById(
      unpackId<Source | Mineral>(this.data.sourceId!)
    );
    if (!source) return;

    if (Memory.rooms[source.pos.roomName].defcon?.level) return;

    const container = this.colony!.sourceContainer(source.id);

    if (
      container instanceof StructureContainer &&
      container.store.getUsedCapacity() > this.creep()!.store.getFreeCapacity()
    ) {
      return {
        obj: container,
        resType:
          source instanceof Source
            ? RESOURCE_ENERGY
            : getAnyStoreResource(container.store)!,
      };
    }

    const dropped = source.pos.findInRange(FIND_DROPPED_RESOURCES, 1, {
      filter: res =>
        res.amount >= this.creep()!.store.getFreeCapacity() &&
        (this.data.targetType === 'source' ||
          res.resourceType === RESOURCE_ENERGY),
    });

    if (dropped.length) {
      const res = _.max(dropped, 'amount');
      return { obj: res, resType: res.resourceType };
    }

    return;
  }

  /** Storage or resource dropped near storage plan pos, energy only */
  private findControllerFrom():
    | { obj: StructureStorage | Resource; resType: RESOURCE_ENERGY }
    | undefined {
    const storage = this.colony?.storage;

    if (storage instanceof StructureStorage)
      return { obj: storage, resType: RESOURCE_ENERGY };

    if (!storage) return;

    // Fix for early RCL, don't continue taking energy if no upgraders
    // otherwise it unnecessarily kills the budget for everything
    if (!this.colony?.census.get().UPGRADER.length) {
      return;
    }

    const dropped = storage
      .findInRange(FIND_DROPPED_RESOURCES, 1)
      .find(res => res.resourceType === RESOURCE_ENERGY);

    if (dropped) {
      return { obj: dropped, resType: RESOURCE_ENERGY };
    }

    return;
  }

  private findTo():
    | { obj: DropoffTarget | RoomPosition; resType: ResourceConstant }
    | undefined {
    switch (this.data.targetType) {
      case 'source':
        return this.findSourceTo();
      case 'controller':
        return this.findControllerTo();
    }
  }

  private findSourceTo():
    | {
        obj:
          | StructureStorage
          | StructureTerminal
          | StructureExtension
          | StructureSpawn
          | StructureTower
          | RoomPosition;
        resType: ResourceConstant;
      }
    | undefined {
    const creep = this.creep()!;
    let target:
      | StructureStorage
      | StructureTerminal
      | StructureExtension
      | StructureSpawn
      | StructureTower
      | RoomPosition
      | undefined;

    // If not carrying energy then put it in terminal, or storage/pos if no terminal
    if (!creep.isCarrying(RESOURCE_ENERGY)) {
      if (this.colony!.terminal instanceof StructureTerminal) {
        target = this.colony!.terminal;
      } else {
        target = this.colony!.storage;
      }

      if (target) {
        return {
          obj: target,
          resType: getAnyStoreResource(creep.store)!,
        };
      }

      return;
    }

    // At this point we do have energy, use it accordingly
    const storage = this.colony!.storage;

    if (
      this.colony?.census
        .get()
        .FILLER?.find(name => !Game.creeps[name].spawning)
    ) {
      target = storage;
    } else {
      // If no filler, then we must do its job too
      const extensions = this.colony!.extensions.filter(
        ext => ext.store.getFreeCapacity(RESOURCE_ENERGY) > 0
      );

      if (extensions.length) {
        // findClosest won't work in other room, handle that
        if (creep.pos.roomName === this.colony!.roomName) {
          target = creep.pos.findClosestByRange(extensions)!;
        } else {
          // TODO: Do better
          target = _.sample(extensions);
        }
      }

      if (!target) {
        target = this.colony!.spawns.find(
          spawn => spawn.store.getFreeCapacity(RESOURCE_ENERGY) > 0
        );
      }

      if (!target) {
        target = this.colony!.towers.find(
          tower =>
            tower.store.getUsedCapacity(RESOURCE_ENERGY) < TOWER_CAPACITY * 0.8
        );
      }
    }

    if (target) {
      return { obj: target, resType: RESOURCE_ENERGY };
    }

    if (storage) {
      return { obj: storage, resType: RESOURCE_ENERGY };
    }

    return;
  }

  private findControllerTo():
    | { obj: StructureContainer | RoomPosition; resType: ResourceConstant }
    | undefined {
    const container = this.colony?.controllerContainer;
    if (
      container instanceof StructureContainer &&
      container.store.getFreeCapacity(RESOURCE_ENERGY) <
        this.creep()!.store.getUsedCapacity(RESOURCE_ENERGY)
    ) {
      return;
    }

    // Limit throughput when dropping on the ground at early RCL
    // otherwise budget hangs at 0 with 5k sitting at controller.
    // Stop picking up energy if budget goes to zero
    if (
      container instanceof RoomPosition &&
      (!this.colony!.budget.getBudget('CONTROLLER') ||
        _.sum(
          container.findInRange(FIND_DROPPED_RESOURCES, 1, {
            filter: res => res.resourceType === RESOURCE_ENERGY,
          }),
          'amount'
        ) >= 500)
    ) {
      return;
    }

    if (container) {
      return { obj: container, resType: RESOURCE_ENERGY };
    }

    return;
  }
}
