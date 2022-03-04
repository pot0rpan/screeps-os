import { config } from 'config';
import { packId, packPos, unpackId } from 'utils/packrat';
import { normalizePos } from 'utils/roomPosition';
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

export class LifetimeUpgraderProcess extends LifetimeProcess<LifetimeUpgraderProcessData> {
  type: ProcessType = 'UPGRADER';

  run() {
    const creep = this.creep();

    if (!this.colony || !creep) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning || this.handleBoosting()) {
      return;
    }

    // Initialize state
    if (!this.data.state) this.data.state = 'fillup';

    // Switch state
    if (
      this.data.state === 'fillup' &&
      creep.store.getFreeCapacity(RESOURCE_ENERGY) <=
        creep.getActiveBodyparts(WORK)
    ) {
      this.data.state = 'work';
      delete this.data.target;
    } else if (
      this.data.state === 'work' &&
      creep.store.getUsedCapacity(RESOURCE_ENERGY) <=
        creep.getActiveBodyparts(WORK)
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

    const range = this.data.state === 'fillup' ? 1 : 3;

    if (creep.pos.getRangeTo(target) > range) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '_MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(target.pos),
          opts: {
            range,
            softObstacles: this.colony.softObstacles,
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
          { creep: creep.name, id: this.data.target }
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

      // These actions should all complete this tick
      delete this.data.target;
    } else {
      this.fork<UpgradeProcessData>(
        'UPGRADE',
        this.name + '_UPGRADE',
        this.priority - 2,
        { creep: creep.name, target: this.data.target }
      );
    }
  }

  findFillupTarget(): FillupTarget | undefined {
    const creep = this.creep()!;

    const link = this.colony!.controllerLink;
    if (link) {
      if (
        (!creep.pos.isNearTo(link) &&
          this.colony!.rcl < 7 &&
          this.stealFromNeighbor(creep, link)) ||
        // If link is empty (cooldown usually) but we withdrew partially,
        // at least use the energy we have while we wait
        (!link.store[RESOURCE_ENERGY] && creep.store[RESOURCE_ENERGY])
      ) {
        this.data.state = 'work';
        delete this.data.target;
        return;
      }

      return link;
    }

    const container = this.colony!.controllerContainer;

    if (container instanceof StructureContainer) {
      // Try to steal energy from an adjacent creep if we'll have to move
      if (
        !creep.pos.isNearTo(container.pos) &&
        this.stealFromNeighbor(creep, container)
      ) {
        this.data.state = 'work';
        delete this.data.target;
        return;
      }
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
        // Try to steal energy from an adjacent creep if we'll have to move
        if (
          !creep.pos.isNearTo(dropped.pos) &&
          this.stealFromNeighbor(creep, dropped)
        ) {
          this.data.state = 'work';
          delete this.data.target;
          return;
        }

        return dropped;
      }
    }

    return;
  }

  findWorkTarget(): WorkTarget | undefined {
    return this.room()?.controller;
  }

  /** Attempt to steal energy from an adjacent upgrader, returns `true` if successful */
  stealFromNeighbor(creep: Creep, target: _HasRoomPosition): boolean {
    for (const name of this.colony!.census.get().UPGRADER) {
      if (name === creep.name) continue;
      const crp = Game.creeps[name];
      const range = creep.pos.getRangeTo(target);

      if (
        crp.store.getUsedCapacity(RESOURCE_ENERGY) >
          crp.getActiveBodyparts(WORK) + creep.getActiveBodyparts(WORK) &&
        crp.pos.getRangeTo(target) < range &&
        crp.pos.isNearTo(creep)
      ) {
        // Have this creep transfer to us.
        // Leave enough for it to use this tick + 1 so it can upgrade and withdraw next tick
        new RoomVisual(creep.pos.roomName).circle(creep.pos.x, creep.pos.y, {
          fill: 'transparent',
          stroke: 'yellow',
          strokeWidth: 0.1,
          radius: 0.55,
        });

        crp.transfer(
          creep,
          RESOURCE_ENERGY,
          Math.min(
            creep.store.getFreeCapacity(RESOURCE_ENERGY),
            crp.store.getUsedCapacity(RESOURCE_ENERGY) -
              crp.getActiveBodyparts(WORK) -
              1 // Leave 1 in creep so it's able to upgrade and withdraw next tick
          )
        );

        return true;
      }
    }

    return false;
  }
}
