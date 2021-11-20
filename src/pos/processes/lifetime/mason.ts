import { config } from 'config';
import { packId, packPos, unpackId } from 'utils/packrat';
import { isDamaged, shouldRepair } from 'utils/structure';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { RepairProcessData } from '../actions/repair';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type FillupTarget = StructureStorage | Resource<RESOURCE_ENERGY>;

type WorkTarget = Structure;

export interface LifetimeMasonProcessData extends LifetimeProcessData {
  state?: 'fillup' | 'work';

  /** Packed ID of target depending on state
   * - `fillup`: storage
   * - `work`: repair target
   */
  target?: string;
}

export class LifetimeMasonProcess extends LifetimeProcess<LifetimeMasonProcessData> {
  type: ProcessType = 'MASON';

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
        this.priority - 2,
        { creep: creep.name, pos: packPos(target.pos), range }
      );
      return;
    }

    if (this.data.state === 'fillup') {
      if (target instanceof Resource) {
        this.fork<PickupProcessData>(
          'PICKUP',
          this.name + '_PICKUP',
          this.priority - 2,
          {
            creep: creep.name,
            id: this.data.target,
          }
        );
      } else {
        this.fork<WithdrawProcessData>(
          'WITHDRAW',
          this.name + '_WITHDRAW',
          this.priority - 2,
          {
            creep: creep.name,
            target: this.data.target,
            type: RESOURCE_ENERGY,
          }
        );
      }
    } else {
      this.fork<RepairProcessData>(
        'REPAIR',
        this.name + '_REPAIR',
        this.priority - 2,
        { creep: creep.name, target: this.data.target }
      );
    }
  }

  validateTask() {
    if (this.data.state === 'fillup') {
      const target = Game.getObjectById(
        unpackId<FillupTarget>(this.data.target!)
      );

      if (!target) return false;

      if (
        target instanceof StructureStorage &&
        target.store.getUsedCapacity(RESOURCE_ENERGY) < CARRY_CAPACITY
      ) {
        return false;
      }
    } else {
      const target = Game.getObjectById(
        unpackId<WorkTarget>(this.data.target!)
      );
      if (!target) return false;
      if (!isDamaged(target)) {
        return false;
      }
    }

    return true;
  }

  findFillupTarget(): FillupTarget | undefined {
    const storage = this.colony!.storage;
    if (storage instanceof StructureStorage) return storage;

    const dropped = storage?.findInRange(FIND_DROPPED_RESOURCES, 1, {
      filter: res => res.resourceType === RESOURCE_ENERGY,
    }) as Resource<RESOURCE_ENERGY>[] | undefined;

    if (dropped?.length) {
      return _.max(dropped, 'amount');
    }

    return;
  }

  findWorkTarget(): WorkTarget | undefined {
    const rooms = this.room()!.memory.defcon?.level
      ? [this.colony!.room]
      : this.colony!.allRooms;

    let damagedStructures: Structure[] = [];

    for (const room of rooms) {
      damagedStructures = damagedStructures.concat(
        room.find(FIND_STRUCTURES, {
          filter: room.memory.defcon?.level
            ? // Only repair ramparts if defcon
              struct =>
                isDamaged(struct) && struct.structureType === STRUCTURE_RAMPART
            : // Otherwise repair everything except containers that got replaced with links
              struct =>
                isDamaged(struct) &&
                (struct.structureType !== STRUCTURE_ROAD ||
                  shouldRepair(struct)) &&
                (struct.structureType !== STRUCTURE_CONTAINER ||
                  !struct.pos
                    .findInRange(FIND_MY_STRUCTURES, 1)
                    .find(s => s.structureType === STRUCTURE_LINK)),
        })
      );
    }

    if (damagedStructures.length) {
      return _.min(damagedStructures, 'hits');
    }

    return;
  }
}
