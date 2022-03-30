import { config } from 'config';
import { packId, packPos, unpackId } from 'utils/packrat';
import { isDamaged, shouldRepair } from 'utils/structure';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { PickupProcessData } from '../actions/pickup';
import { RepairProcessData } from '../actions/repair';
import { WithdrawProcessData } from '../actions/withdraw';
import { DEFCON_RED } from '../colony/defense';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type FillupTarget =
  | StructureStorage
  | Resource<RESOURCE_ENERGY>
  | StructureContainer;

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
      delete this.data.target;

      const target =
        this.data.state === 'fillup'
          ? this.findFillupTarget()
          : this.findWorkTarget(creep);

      if (target) this.data.target = packId(target.id);
    }

    if (!this.data.target) {
      creep.sayBored();
      this.suspend = config.ticks.MASON || false;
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

    if (this.data.state === 'work') {
      creep.say((target as any).hits);
    }

    const range =
      this.data.state === 'fillup' ? 1 : target.pos.isNearEdge(3) ? 1 : 3;

    if (creep.pos.getRangeTo(target) > range) {
      // Try to avoid pathing near hostiles, unless protected by a rampart
      const inHostileRange: Record<string, _HasRoomPosition> = {};

      if (this.colony.room.memory.defcon?.level === DEFCON_RED) {
        for (const hostile of this.colony.room.findViolentHostiles()) {
          for (const pos of hostile.pos.getAdjacentPositions(3)) {
            if (
              !pos
                .lookFor(LOOK_STRUCTURES)
                .find(struct => struct.structureType === STRUCTURE_RAMPART)
            ) {
              inHostileRange[pos.toString()] = { pos };
            }
          }
        }
      }

      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '_MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(target.pos),
          opts: {
            range,
            allowHostile: false,
            obstacles: Object.values(inHostileRange),
          },
        }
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
    // Containers and dropped if in outpost
    if (this.creep()!.room.name !== this.colony!.roomName) {
      const dropped = this.creep()!.pos.findClosestByRange(
        FIND_DROPPED_RESOURCES,
        {
          filter: res =>
            res.resourceType === RESOURCE_ENERGY &&
            res.amount > this.creep()!.store.getFreeCapacity(RESOURCE_ENERGY),
        }
      );

      if (dropped) {
        return dropped as Resource<RESOURCE_ENERGY>;
      }

      const container =
        this.creep()!.pos.findClosestByRange<StructureContainer>(
          FIND_STRUCTURES,
          {
            filter: struct =>
              struct.structureType === STRUCTURE_CONTAINER &&
              struct.store.getUsedCapacity(RESOURCE_ENERGY) >
                this.creep()!.store.getFreeCapacity(RESOURCE_ENERGY),
          }
        );

      if (container) {
        return container;
      }
    }

    const storage = this.colony!.storage;
    let storagePos: RoomPosition | undefined;

    if (storage instanceof StructureStorage) {
      if (storage.store.getUsedCapacity(RESOURCE_ENERGY)) {
        return storage;
      }
      storagePos = storage.pos;
    } else {
      storagePos = storage;
    }

    const dropped = storagePos?.findInRange(FIND_DROPPED_RESOURCES, 1, {
      filter: res => res.resourceType === RESOURCE_ENERGY,
    }) as Resource<RESOURCE_ENERGY>[] | undefined;

    if (dropped?.length) {
      return _.max(dropped, 'amount');
    }

    return;
  }

  findWorkTarget(creep: Creep): WorkTarget | undefined {
    let damagedStructures: Structure[] = [];

    if (!this.colony!.room.memory.defcon?.level && creep.memory._repairAll) {
      // Find any non-ramparts to repair in colony and outposts
      for (const room of this.colony!.allRooms) {
        // Skip outposts with invaders
        if (room.name !== this.colony!.roomName && room.memory.defcon?.level) {
          continue;
        }

        damagedStructures = damagedStructures.concat(
          room.find(FIND_STRUCTURES, {
            filter: struct => {
              if (!isDamaged(struct)) return false;

              // Fake hits if struct is in same room as creep
              const mockedStruct = {
                structureType: struct.structureType,
                hits:
                  struct.pos.roomName === creep.pos.roomName &&
                  struct.hits < struct.hitsMax * 0.6
                    ? struct.hits * 0.6
                    : struct.hits,
                hitsMax: struct.hitsMax,
              };

              // Otherwise repair everything except ramparts and containers that got replaced with links
              // We don't currently place walls, so ignore those also
              return (
                (struct.structureType !== STRUCTURE_RAMPART ||
                  struct.hits === 1) &&
                shouldRepair(mockedStruct) &&
                (struct.structureType !== STRUCTURE_CONTAINER ||
                  !struct.pos
                    .findInRange(FIND_MY_STRUCTURES, 1)
                    .find(s => s.structureType === STRUCTURE_LINK)) &&
                struct.structureType !== STRUCTURE_WALL
              );
            },
          })
        );
      }
    }

    // Repair ramparts if nothing else to repair
    if (!damagedStructures.length) {
      damagedStructures = this.colony!.ramparts;
    }

    // Ignore controller ramparts if defcon, need to just send blinkies to defend instead
    if (this.colony!.room.memory.defcon?.level) {
      damagedStructures = damagedStructures.filter(
        struct => !struct.pos.isNearTo(this.colony!.controller!)
      );
    }

    if (!damagedStructures.length) return;

    // Sort by hits/hitsMax ratio, with some modifications
    return _.min(damagedStructures, struct => {
      let hpPercent = struct.hits / struct.hitsMax;

      // Favor structures that are closer but only if sufficiently damaged and not rampart
      if (
        struct.structureType !== STRUCTURE_RAMPART &&
        struct.pos.roomName === creep.pos.roomName &&
        struct.hits < struct.hitsMax * 0.6
      ) {
        if (creep.pos.getRangeTo(struct) <= 15) {
          // Give big boost to nearby structures
          hpPercent *= 0.4;
        } else {
          // Slight boost to structures in the same room
          hpPercent *= 0.6;
        }
      }

      // Clamp to 0-1 inclusive
      return Math.min(1, Math.max(0, hpPercent));
    });
  }
}
