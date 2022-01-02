import { Colony } from './Colony';

export interface LabReaction {
  ingredient1: ResourceConstant;
  ingredient2: ResourceConstant;
  output: ResourceConstant;
  amount: number;
}

export interface ColonyAlchemyMemory {
  reaction?: LabReaction;
}

export class Alchemy {
  private colony: Colony;

  constructor(colony: Colony) {
    this.colony = colony;
  }

  private get memory(): ColonyAlchemyMemory {
    if (!Memory.POS.colonies[this.colony.roomName].lab) {
      Memory.POS.colonies[this.colony.roomName].lab = {};
    }
    return Memory.POS.colonies[this.colony.roomName].lab!;
  }

  public getCurrentReaction(): LabReaction | undefined {
    return this.memory.reaction;
  }

  public setCurrentReaction(newReaction: LabReaction | undefined): void {
    this.memory.reaction = newReaction;
  }
}
