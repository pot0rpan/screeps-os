import { config } from 'config';
import { Kernel } from 'pos/os/Kernel';
import { SerializedProcess } from 'pos/os/Process';
import { packId, packPos, unpackId } from 'utils/packrat';
import { getAnyStoreResource } from 'utils/store';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { TransferProcessData } from '../actions/transfer';
import { WithdrawProcessData } from '../actions/withdraw';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

type AlchemistTarget = StructureLab | StructureTerminal;

/**
 * A task defines moving a specified amount of a single resource,
 * from N structures to 1 structure.
 */
interface AlchemistTask {
  state?: 'WITHDRAW' | 'TRANSFER';

  /** Packed withdraw target IDs */
  from: string[];

  /** Packed transfer target ID */
  to: string;

  resourceType: ResourceConstant;

  /** TOTAL amount to move, if 3 froms with 100 each, this should be 300 */
  amount?: number;
}

export interface LifetimeAlchemistProcessData extends LifetimeProcessData {
  task?: AlchemistTask;
}

export class LifetimeAlchemistProcess extends LifetimeProcess<LifetimeAlchemistProcessData> {
  type: ProcessType = 'ALCHEMIST';

  terminal: StructureTerminal = null!;
  inputLabs: StructureLab[] = [];
  outputLabs: StructureLab[] = [];

  constructor(proc: SerializedProcess, kernel: Kernel) {
    super(proc, kernel);
  }

  run() {
    const creep = this.creep();

    if (
      !creep ||
      !(this.colony?.terminal instanceof StructureTerminal) ||
      !this.colony.terminal.isActive()
    ) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    this.terminal = this.colony.terminal;
    this.inputLabs = this.colony.inputLabs;
    this.outputLabs = this.colony.outputLabs;

    if (!this.data.task) {
      this.data.task = this.findTask(creep);
      if (!this.data.task) {
        creep.sayBored();
        this.suspend = config.ticks.ALCHEMIST || 10;
        return;
      }
    }

    this.logger.debug(
      JSON.stringify(
        {
          task: this.data.task,
          reaction: this.colony!.alchemy.getCurrentReaction(),
        },
        null,
        2
      )
    );

    this.handleTask(creep, this.data.task);
  }

  private findTask(creep: Creep): AlchemistTask | undefined {
    // Don't start any new tasks if we may not be alive long enough to complete them
    if ((creep.ticksToLive || 0) < 50) return;

    let task: AlchemistTask | undefined = undefined;

    // If we completed a task and we're still holding resources, deposit them in terminal
    if (creep.store.getUsedCapacity()) {
      return {
        from: [],
        to: packId(this.terminal.id),
        resourceType: creep.getAnyCarryingResource()!,
        state: 'TRANSFER',
      };
    }

    if (!task) {
      task = this.findBoostTask();
    }

    if (!task) {
      task = this.findReactionTask();
    }

    if (!task && !Memory.rooms[this.colony!.roomName]?.defcon?.level) {
      task = this.findScavengeTask();
    }

    return task;
  }

  private findReactionTask(): AlchemistTask | undefined {
    const reaction = this.colony!.alchemy.getCurrentReaction();

    if (!reaction) return;

    const [labInA, labInB] = this.inputLabs;

    // Empty input labs that are full of the wrong resource
    if (labInA.mineralType && labInA.mineralType !== reaction.ingredient1) {
      return {
        from: [packId(labInA.id)],
        to: packId(this.terminal.id),
        resourceType: labInA.mineralType!,
      };
    }
    if (labInB.mineralType && labInB.mineralType !== reaction.ingredient2) {
      return {
        from: [packId(labInB.id)],
        to: packId(this.terminal.id),
        resourceType: labInB.mineralType!,
      };
    }

    // If more ingredients are needed, fill input labs
    const inAmountA = labInA.store[reaction.ingredient1] || 0;
    const inAmountB = labInB.store[reaction.ingredient2] || 0;
    const outputAmount = _.sum(
      this.outputLabs,
      lab => lab.store[reaction.output]
    );
    const totalInLabs = Math.min(inAmountA, inAmountB) + outputAmount;

    this.logger.debug(
      JSON.stringify(
        {
          inAmountA,
          inAmountB,
          outputAmount,
          totalInLabs,
          reaction,
        },
        null,
        2
      )
    );

    if (totalInLabs < reaction.amount) {
      // Need more, find what we actually need more of
      const inputNeeded = reaction.amount - outputAmount;

      if (inAmountA < inputNeeded) {
        if (
          this.terminal.store.getUsedCapacity(reaction.ingredient1) >=
          inputNeeded - inAmountA
        ) {
          return {
            from: [packId(this.terminal.id)],
            to: packId(labInA.id),
            resourceType: reaction.ingredient1,
            amount: inputNeeded - inAmountA,
          };
        } else {
          this.logger.warn(
            'Not enough resources in terminal to fulfull reaction order, reducing reaction amount'
          );
          reaction.amount = totalInLabs;
        }
      } else if (inAmountB < inputNeeded) {
        if (
          this.terminal.store.getUsedCapacity(reaction.ingredient2) >=
          inputNeeded - inAmountB
        ) {
          return {
            from: [packId(this.terminal.id)],
            to: packId(labInB.id),
            resourceType: reaction.ingredient2,
            amount: inputNeeded - inAmountB,
          };
        } else {
          this.logger.warn(
            'Not enough resources in terminal to fulfull reaction order, reducing reaction amount'
          );
          reaction.amount = totalInLabs;
        }
      }
    }

    //? Input labs are fully prepared at this point

    // Empty output labs that are full of the wrong resource
    const wrongOutputLabs = this.outputLabs.filter(
      lab => lab.mineralType && lab.mineralType !== reaction.output
    );
    if (wrongOutputLabs.length) {
      // Handle case where output labs have multiple different wrong resources
      const wrongResourceTypes = _.groupBy(wrongOutputLabs, 'mineralType');
      delete wrongResourceTypes.undefined; // Remove any that are empty, if any
      const labsToEmpty = _.max(wrongResourceTypes, 'length');

      // Should always be true, just in case
      if (labsToEmpty.length) {
        return {
          from: labsToEmpty.map(lab => packId(lab.id)),
          to: packId(this.terminal.id),
          resourceType: labsToEmpty[0].mineralType!,
        };
      }
    }

    // Empty output labs that are full enough to be worth withdrawing,
    // or if the reaction is done and they won't be getting any more full
    const fullOutputLabs = this.outputLabs.filter(lab => {
      const amountInLab = lab.store.getUsedCapacity(reaction.output) || 0;

      if (amountInLab <= 0) return false;

      // Reaction is complete, just need to grab it all from the output labs now
      if (outputAmount >= reaction.amount) {
        return true;
      }

      // Reaction still in process, only grab from output labs that are full enough
      return amountInLab >= 100;
    });

    if (fullOutputLabs.length) {
      return {
        from: fullOutputLabs.map(lab => packId(lab.id)),
        to: packId(this.terminal.id),
        resourceType: reaction.output,
      };
    }

    return;
  }

  private findBoostTask(): AlchemistTask | undefined {
    const outputLabs = this.colony!.outputLabs;

    const byType = _.groupBy(this.colony!.alchemy.getBoostQueue(), 'compound');

    next_type: for (const type in byType) {
      // Find existing boost lab, or make a new one
      let boostLab: StructureLab | undefined;
      const compound = type as MineralCompoundConstant;

      next_request: for (const boost of byType[compound]) {
        if (boost.lab) {
          const lab = Game.getObjectById(boost.lab);

          if (lab) {
            boostLab = lab;
            break next_request;
          } else {
            delete boost.lab;
          }
        }
      }

      // If no lab set aside for this compound, find one to use
      if (!boostLab) {
        boostLab = outputLabs.shift();

        if (!boostLab) continue next_type;
      }

      // Make sure all requests for same compound have the correct lab assigned
      for (const boost of byType[compound]) {
        boost.lab = boostLab.id;
      }

      const totalNeeded = _.sum(byType[compound], 'amount');
      const amountInLab = boostLab.store[compound];
      const remaining = totalNeeded - amountInLab;
      const spaceInLab = boostLab.store.getFreeCapacity(compound);

      // Handle emptying wrong resource, filling correct
      if (boostLab.mineralType && boostLab.mineralType !== compound) {
        return {
          from: [packId(boostLab.id)],
          to: packId(this.terminal.id),
          resourceType: boostLab.mineralType,
        };
      } else if (remaining > 0 && spaceInLab > 0) {
        return {
          from: [packId(this.terminal.id)],
          to: packId(boostLab.id),
          resourceType: compound,
          amount: Math.min(spaceInLab, remaining),
        };
      }
    }

    return;
  }

  private findScavengeTask(): AlchemistTask | undefined {
    const getScavengeTask = (
      ruinsOrTombstones: (Ruin | Tombstone)[]
    ): AlchemistTask | undefined => {
      for (const thing of ruinsOrTombstones) {
        if (thing.store.getUsedCapacity()) {
          for (const _resourceType in thing.store) {
            const resourceType = _resourceType as ResourceConstant;

            const range = creep.pos.getRangeTo(thing);

            if (
              thing.store[resourceType] < 50 || // Ignore all < 50
              (resourceType === RESOURCE_ENERGY &&
                thing.store[resourceType] < 50 + range * 2) // Ignore energy < 50-150 based on range
            ) {
              continue;
            }

            if ((creep.ticksToLive || Infinity) < range * 2.1) {
              continue;
            }

            return {
              from: [packId(thing.id)],
              to: packId(this.terminal.id),
              resourceType,
              amount: Math.min(
                thing.store.getUsedCapacity(resourceType),
                creep.store.getFreeCapacity(resourceType)
              ),
            };
          }
        }
      }

      return;
    };

    const creep = this.creep()!;

    return (
      getScavengeTask(creep.room.find(FIND_RUINS)) ||
      getScavengeTask(creep.room.find(FIND_TOMBSTONES))
    );
  }

  private handleTask(creep: Creep, task: AlchemistTask): void {
    // Initialize state
    if (!task.state) {
      if (
        creep.store.getFreeCapacity(task.resourceType) &&
        creep.store.getUsedCapacity(task.resourceType) <
          (task.amount || Infinity)
      ) {
        task.state = 'WITHDRAW';
      } else {
        task.state = 'TRANSFER';
      }
    }

    if (task.state === 'WITHDRAW' && !task.from.length) {
      creep.say('no froms');
      task.state = 'TRANSFER';
    }

    if (task.state === 'WITHDRAW') {
      // If carrying wrong stuff, transfer to terminal
      if (
        creep.store.getUsedCapacity(task.resourceType) !==
        creep.store.getUsedCapacity()
      ) {
        if (creep.pos.isNearTo(this.terminal)) {
          this.fork<TransferProcessData>(
            'TRANSFER',
            this.name + '-TRANSFER',
            this.priority - 2,
            {
              creep: creep.name,
              target: packId(this.terminal.id),
              type: creep
                .getCarryingResources()
                .find(res => res !== task.resourceType)!,
            }
          );
        } else {
          this.fork<MoveProcessData>(
            'MOVE',
            this.name + '-MOVE',
            this.priority - 2,
            {
              creep: creep.name,
              pos: packPos(this.terminal.pos),
              opts: { range: 1 },
            }
          );
        }
        return;
      }

      if (!creep.store.getFreeCapacity()) {
        creep.say('full');
        task.state = 'TRANSFER';
        return;
      }

      // Get next thing to withdraw from if available
      // If none to withdraw from left, switch to transfer
      const from = Game.getObjectById(unpackId<AlchemistTarget>(task.from[0]));

      // Make sure from didn't get destroyed
      if (!from) {
        creep.say('no from');
        task.from = task.from.slice(1);
        return;
      }

      // Make sure from has some resources left
      if (!from.store.getUsedCapacity(task.resourceType)) {
        creep.say('from empty');
        task.from = task.from.slice(1);
        return;
      }

      // Finally, withdraw or move to it
      if (creep.pos.isNearTo(from)) {
        this.fork<WithdrawProcessData>(
          'WITHDRAW',
          this.name + '-WITHDRAW',
          this.priority - 2,
          {
            creep: creep.name,
            target: task.from[0],
            type: task.resourceType,
            amount:
              task.amount &&
              task.amount < (from.store.getUsedCapacity(task.resourceType) || 0)
                ? Math.min(
                    task.amount,
                    creep.store.getFreeCapacity(task.resourceType)
                  )
                : undefined,
          }
        );
        // We may be done with this `from`, remove it from the list if empty
        // TODO: Only remove if it will be empty after withdrawing
        task.from = task.from.slice(1);
        if (!task.from.length) task.state = 'TRANSFER';
      } else {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(from.pos),
            opts: { range: 1 },
          }
        );
      }
    } else if (task.state === 'TRANSFER') {
      if (!creep.store.getUsedCapacity()) {
        // creep.say('hmm');
        delete this.data.task;
        return;
      }

      //! NEVER TRANSITION TO `WITHDRAW` HERE, ONLY DELETE TASK WHEN COMPLETE OR INVALID
      const to = Game.getObjectById(unpackId<AlchemistTarget>(task.to));

      if (!to) {
        creep.say('no to');
        delete this.data.task;
        return;
      }

      if (
        to instanceof StructureLab &&
        to.mineralType &&
        to.mineralType !== task.resourceType
      ) {
        creep.say('lab wrong');
        delete this.data.task;
        return;
      }

      if (creep.pos.isNearTo(to)) {
        const amount = Math.min(
          task.amount || Infinity,
          creep.store.getUsedCapacity(task.resourceType),
          to.store.getFreeCapacity(task.resourceType) || 0
        );

        this.fork<TransferProcessData>(
          'TRANSFER',
          this.name + '-TRANSFER',
          this.priority - 2,
          {
            creep: creep.name,
            target: task.to,
            type: task.resourceType,
            amount,
          }
        );

        // Update remaining reaction amount if we just transfered the reaction output to terminal
        // Remove the current reaction if it's complete
        const reaction = this.colony?.alchemy.getCurrentReaction();
        if (
          to instanceof StructureTerminal &&
          task.resourceType === reaction?.output
        ) {
          const remainingAmount = reaction.amount - amount;

          if (remainingAmount > 0) {
            this.colony!.alchemy.setCurrentReaction({
              ...reaction,
              amount: remainingAmount,
            });
          } else {
            this.colony!.alchemy.setCurrentReaction(undefined);
          }
        }

        // Check if task is completed, or still needs more trips
        if (task.amount) {
          task.amount -= amount;
        }

        if ((task.amount || 0) <= 0) {
          delete this.data.task;
        } else {
          console.log(
            'switching to withdraw, more resources to move of same type'
          );

          task.state = 'WITHDRAW';
        }
      } else {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(to.pos),
            opts: { range: 1 },
          }
        );
      }
    }
  }
}
