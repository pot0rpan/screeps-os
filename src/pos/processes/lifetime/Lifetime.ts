import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';

export interface LifetimeProcessData extends ColonySubProcessData {
  /** Creep name */
  creep: string;
}

export abstract class LifetimeProcess<
  T extends LifetimeProcessData = LifetimeProcessData
> extends ColonySubProcess<T> {
  /** Get the creep for this lifetime process */
  creep(): Creep | undefined {
    return Game.creeps[this.data.creep];
  }

  /** Creep action tasks (like MOVE) may call this to see if it should continue */
  validateTask(taskType: ProcessType): boolean {
    return true;
  }
}
