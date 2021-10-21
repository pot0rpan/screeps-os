import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';

export interface LifetimeProcessData extends ColonySubProcessData {
  /** Creep name */
  creep: string;
}

export abstract class LifetimeProcess extends ColonySubProcess {
  data: LifetimeProcessData | undefined;

  /** Get the creep for this lifetime process */
  creep(): Creep | undefined {
    if (!this.data) return;
    return Game.creeps[this.data.creep];
  }
}
