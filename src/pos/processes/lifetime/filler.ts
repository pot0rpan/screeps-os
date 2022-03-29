import { packId, packPos, unpackId } from 'utils/packrat';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { TransferProcessData } from '../actions/transfer';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type FillupTarget = StructureStorage | Resource<RESOURCE_ENERGY>;

type WorkTarget =
  | StructureExtension
  | StructureSpawn
  | StructureTower
  | StructureLab;

export interface LifetimeFillerProcessData extends LifetimeProcessData {
  state?: 'fillup' | 'work';

  /** Packed ID of target depending on state
   * - `fillup`: storage
   * - `work`: extension, spawn, tower
   */
  target?: string;
}

export class LifetimeFillerProcess extends LifetimeProcess<LifetimeFillerProcessData> {
  type: ProcessType = 'FILLER';

  run() {
    const creep = this.creep();

    if (!this.colony || !creep) {
      this.complete = true;
      this.handleCreepDeath();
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
    if (!this.data.target || !this.validateTask()) {
      const target =
        this.data.state === 'fillup'
          ? this.findFillupTarget()
          : this.findWorkTarget();

      if (target) this.data.target = packId(target.id);
    }

    if (!this.data.target) {
      creep.sayBored();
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

    if (!creep.pos.isNearTo(target)) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        { creep: creep.name, pos: packPos(target.pos), opts: { range: 1 } }
      );
      return;
    }

    if (this.data.state === 'fillup') {
      if (target instanceof Resource) {
        this.fork<PickupProcessData>(
          'PICKUP',
          this.name + '-PICKUP',
          this.priority - 2,
          { creep: creep.name, id: this.data.target }
        );
      } else {
        this.fork<WithdrawProcessData>(
          'WITHDRAW',
          this.name + '-WITHDRAW',
          this.priority - 2,
          {
            creep: creep.name,
            target: this.data.target,
            type: RESOURCE_ENERGY,
          }
        );
      }
      delete this.data.target;
    } else {
      // Withdraw if we're not full and near storage or terminal
      if (creep.store.getFreeCapacity(RESOURCE_ENERGY)) {
        const storage = this.colony.storage;
        const terminal = this.colony.terminal;

        if (
          storage instanceof StructureStorage &&
          creep.pos.isNearTo(storage)
        ) {
          if (storage.store.getUsedCapacity(RESOURCE_ENERGY)) {
            creep.withdraw(storage, RESOURCE_ENERGY);
          }
        } else if (
          terminal instanceof StructureTerminal &&
          creep.pos.isNearTo(terminal)
        ) {
          if (terminal.store.getUsedCapacity(RESOURCE_ENERGY)) {
            creep.withdraw(terminal, RESOURCE_ENERGY);
          }
        }
      }

      this.fork<TransferProcessData>(
        'TRANSFER',
        this.name + '-TRANSFER',
        this.priority - 2,
        { creep: creep.name, target: this.data.target, type: RESOURCE_ENERGY }
      );

      // If we transfer, we're done with this target
      delete this.data.target;

      // If we'll still have energy after this transfer,
      // find a new target and move to it this same tick
      if (
        creep.store.getUsedCapacity(RESOURCE_ENERGY) >
        (target as WorkTarget).store.getFreeCapacity(RESOURCE_ENERGY)
      ) {
        const nextTarget = this.findWorkTarget(target.id);
        if (nextTarget) {
          this.data.target = packId(nextTarget.id);
          if (!creep.pos.isNearTo(nextTarget)) {
            this.fork<MoveProcessData>(
              'MOVE',
              this.name + '-MOVE',
              this.priority - 2,
              {
                creep: creep.name,
                pos: packPos(nextTarget.pos),
                opts: { range: 1 },
              }
            );
          }
        }
      }
    }
  }

  validateTask() {
    if (this.data.state === 'fillup') {
      const target = Game.getObjectById(
        unpackId<FillupTarget>(this.data.target!)
      );

      if (!target) return false;

      const targetEnergy =
        target instanceof StructureStorage
          ? target.store.getUsedCapacity(RESOURCE_ENERGY)
          : target.amount;

      if (targetEnergy < CARRY_CAPACITY) {
        return false;
      }
    } else {
      const target = Game.getObjectById(
        unpackId<WorkTarget>(this.data.target!)
      );
      if (!target) return false;
      if (!target.store.getFreeCapacity(RESOURCE_ENERGY)) {
        return false;
      }
    }

    return true;
  }

  findFillupTarget(): FillupTarget | undefined {
    const storage = this.colony!.storage;
    if (
      storage instanceof StructureStorage &&
      storage.store.getUsedCapacity(RESOURCE_ENERGY) > CARRY_CAPACITY
    ) {
      return storage;
    }

    if (storage instanceof RoomPosition) {
      const dropped = storage.findInRange(FIND_DROPPED_RESOURCES, 1, {
        filter: { resourceType: RESOURCE_ENERGY },
      }) as Resource<RESOURCE_ENERGY>[];

      if (dropped.length) {
        return this.creep()!.pos.findClosestByRange(dropped)!;
      }
    }
    return;
  }

  findWorkTarget(ignore?: string): WorkTarget | undefined {
    // Towers
    let target: WorkTarget | undefined = this.colony!.towers.find(
      tower =>
        tower.store.getUsedCapacity(RESOURCE_ENERGY) < TOWER_CAPACITY * 0.6
    );

    // Boost labs
    if (!target) {
      for (const lab of this.colony!.outputLabs) {
        if (lab.store[RESOURCE_ENERGY] < 1000) {
          return lab;
        }
      }
    }

    // Extensions and spawns
    if (!target) {
      const targets: (StructureExtension | StructureSpawn)[] =
        this.colony!.extensions.filter(
          ext => ext.store.getFreeCapacity(RESOURCE_ENERGY) && ext.id !== ignore
        );

      // Only fill spawns if no Operator to fill them
      if (!this.colony!.census.get().OPERATOR.length) {
        targets.push(
          ...this.colony!.spawns.filter(
            spawn =>
              spawn.store.getFreeCapacity(RESOURCE_ENERGY) &&
              spawn.id !== ignore
          )
        );
      }

      // Cheap adjacent look first before finding by path
      const creep = this.creep()!;
      target = targets.find(ext => ext.pos.isNearTo(creep));

      if (!target) {
        target =
          creep.pos.findClosestByPath(targets, {
            range: 1,
            ignoreCreeps: true,
          }) ?? undefined;
      }
    }

    return target;
  }
}
