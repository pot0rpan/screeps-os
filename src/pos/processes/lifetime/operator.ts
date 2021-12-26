import { config } from 'config';
import { packId, unpackId } from 'utils/packrat';
import { getStoreResources } from 'utils/store';
import { ProcessType } from '..';
import { TransferProcessData } from '../actions/transfer';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeOperatorProcessData extends LifetimeProcessData {
  state?: 'refill' | 'transfer';

  task?: OperatorTask;
}

interface OperatorTask {
  /** Packed `from` ID */
  from: string;

  /** Packed `to` ID */
  to: string;

  /** Resource type */
  type: ResourceConstant;

  /** Resource amount */
  amount: number;
}

export class LifetimeOperatorProcess extends LifetimeProcess<LifetimeOperatorProcessData> {
  type: ProcessType = 'OPERATOR';

  MIN_TERMINAL_ENERGY = 40000;
  MAX_TERMINAL_ENERGY = 45000;

  protected shouldUseSpawn(spawn: StructureSpawn): boolean {
    return !!this.colony?.roomPlanner.bunkerCenter?.isNearTo(spawn.pos);
  }

  run() {
    const creep = this.creep();

    if (!this.colony || !creep) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      // Set spawn direction
      (
        creep.pos
          .lookFor(LOOK_STRUCTURES)
          .find(struct => struct.structureType === STRUCTURE_SPAWN) as
          | StructureSpawn
          | undefined
      )?.spawning?.setDirections([BOTTOM_LEFT]);

      return;
    }

    if (!this.data.task) {
      this.data.task = this.findTask();
    }

    if (!this.data.task) {
      creep.say('🚬');

      // Get rid of unused resources
      // This can happen if spawn regenerates some energy by the time we withdraw/transfer
      if (creep.store.getUsedCapacity() > 0) {
        this.fork<TransferProcessData>(
          'TRANSFER',
          this.name + '-TRANSFER',
          this.priority - 2,
          {
            creep: creep.name,
            target: packId((this.colony.storage as StructureStorage).id),
            type: creep.getAnyCarryingResource()!,
          }
        );
      }

      return;
    }

    const task = this.data.task;

    // Deposit all wrong resources in terminal or storage
    if (creep.getCarryingResources().find(res => res !== task.type)) {
      const storage = this.colony.storage as StructureStorage;
      const terminal = this.colony.terminal;

      this.fork<TransferProcessData>(
        'TRANSFER',
        this.name + '-TRANSFER',
        this.priority - 2,
        {
          creep: creep.name,
          target: (terminal instanceof StructureTerminal ? terminal : storage)
            .id,
          type: creep.getAnyCarryingResource()!,
        }
      );
      return;
    }

    // Withdraw resource `type` from `from` if we don't have the needed amount
    if (
      creep.store.getFreeCapacity(task.type) &&
      creep.store.getUsedCapacity(task.type) < task.amount
    ) {
      this.fork<WithdrawProcessData>(
        'WITHDRAW',
        this.name + '-WITHDRAW',
        this.priority - 2,
        {
          creep: creep.name,
          target: task.from,
          type: task.type,
          amount:
            task.amount > creep.store.getFreeCapacity(task.type)
              ? undefined
              : task.amount,
        }
      );
      return;
    }

    // Creep should be carrying the correct resource, transfer it
    this.fork<TransferProcessData>(
      'TRANSFER',
      this.name + '-TRANSFER',
      this.priority - 2,
      {
        creep: creep.name,
        target: task.to,
        type: task.type,
        amount:
          task.amount > creep.store.getUsedCapacity(task.type)
            ? undefined
            : task.amount,
      }
    );

    // Update remaining amount
    task.amount -= Math.min(
      creep.store.getUsedCapacity(task.type),
      task.amount
    );

    // Clear task if complete
    if (task.amount <= 0) {
      const to = Game.getObjectById(unpackId(task.to));
      if (to instanceof StructureLink) {
        this.colony.queueLinkTransfer(
          task.to,
          packId(this.colony.controllerLink!.id)
        );
      }
      delete this.data.task;
    }
  }

  private findTask(): OperatorTask | undefined {
    const storage = this.colony!.storage as StructureStorage;

    // Refill spawn
    const spawn = this.colony!.spawns.find(
      spawn =>
        spawn.store.getFreeCapacity(RESOURCE_ENERGY) &&
        spawn.pos.isNearTo(this.creep()!)
    );

    if (
      spawn &&
      storage.store.getUsedCapacity(RESOURCE_ENERGY) >
        spawn.store.getFreeCapacity(RESOURCE_ENERGY)
    ) {
      return {
        from: packId(storage.id),
        to: packId(spawn.id),
        type: RESOURCE_ENERGY,
        amount: spawn.store.getFreeCapacity(RESOURCE_ENERGY),
      };
    }

    // Refill towers
    const towers = this.colony!.towers.filter(
      tower =>
        tower.store.getUsedCapacity(RESOURCE_ENERGY) < TOWER_CAPACITY * 0.6
    );

    if (towers.length) {
      const tower = _.min(towers, tower =>
        tower.store.getUsedCapacity(RESOURCE_ENERGY)
      );

      if (
        storage.store.getUsedCapacity(RESOURCE_ENERGY) >
        tower.store.getFreeCapacity(RESOURCE_ENERGY)
      ) {
        return {
          from: packId(storage.id),
          to: packId(tower.id),
          type: RESOURCE_ENERGY,
          amount: tower.store.getFreeCapacity(RESOURCE_ENERGY),
        };
      }
    }

    // Handle center link
    const { centerLink, controllerLink } = this.colony!;

    if (!centerLink) return;

    if (controllerLink) {
      if (
        controllerLink.store.getUsedCapacity(RESOURCE_ENERGY) <
          config.MIN_LINK_ENERGY &&
        storage.store.getUsedCapacity(RESOURCE_ENERGY) >
          centerLink.store.getFreeCapacity(RESOURCE_ENERGY)
      ) {
        // Controller link is empty, fill center link and create transfer request
        if (
          centerLink.store.getUsedCapacity(RESOURCE_ENERGY) <
          config.MAX_LINK_ENERGY
        ) {
          return {
            from: packId(storage.id),
            to: packId(centerLink.id),
            type: RESOURCE_ENERGY,
            amount: centerLink.store.getFreeCapacity(RESOURCE_ENERGY),
          };
        } else {
          // Just queue transfer if link already full, continue looking for new task
          this.colony!.queueLinkTransfer(
            packId(centerLink.id),
            packId(controllerLink.id)
          );
          return;
        }
      }
    }

    if (
      centerLink.store.getUsedCapacity(RESOURCE_ENERGY) > config.MAX_LINK_ENERGY
    ) {
      // Empty center link if full since controller must not need it
      return {
        from: packId(centerLink.id),
        to: packId(storage.id),
        type: RESOURCE_ENERGY,
        amount: centerLink.store.getUsedCapacity(RESOURCE_ENERGY),
      };
    }

    // Terminal balancing
    const terminal = this.colony!.terminal;
    if (!(terminal instanceof StructureTerminal)) {
      return;
    }

    // Move non-energy resources from storage to terminal
    if (getStoreResources(storage.store).length > 1) {
      const type = getStoreResources(storage.store).find(
        res => res !== RESOURCE_ENERGY
      )!;
      return {
        from: packId(storage.id),
        to: packId(terminal.id),
        type,
        amount: Math.min(
          storage.store.getUsedCapacity(type),
          terminal.store.getFreeCapacity(type)
        ),
      };
    }

    // Keep terminal stocked with ~10k energy
    if (
      terminal.store.getUsedCapacity(RESOURCE_ENERGY) < this.MIN_TERMINAL_ENERGY
    ) {
      return {
        from: packId(storage.id),
        to: packId(terminal.id),
        type: RESOURCE_ENERGY,
        amount: Math.min(
          terminal.store.getFreeCapacity(RESOURCE_ENERGY),
          storage.store.getUsedCapacity(RESOURCE_ENERGY),
          this.MIN_TERMINAL_ENERGY -
            terminal.store.getUsedCapacity(RESOURCE_ENERGY)
        ),
      };
    }

    if (
      terminal.store.getUsedCapacity(RESOURCE_ENERGY) > this.MAX_TERMINAL_ENERGY
    ) {
      return {
        from: packId(terminal.id),
        to: packId(storage.id),
        type: RESOURCE_ENERGY,
        amount: Math.min(
          storage.store.getFreeCapacity(RESOURCE_ENERGY),
          terminal.store.getUsedCapacity(RESOURCE_ENERGY),
          terminal.store.getUsedCapacity(RESOURCE_ENERGY) -
            this.MAX_TERMINAL_ENERGY
        ),
      };
    }

    return;
  }
}
