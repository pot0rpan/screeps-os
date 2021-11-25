import { Kernel } from 'pos/os/Kernel';
import { SerializedProcess } from 'pos/os/Process';
import { LifetimeProcessType, ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';

export interface LifetimeProcessData extends ColonySubProcessData {
  /** Creep name */
  creep: string;
}

export abstract class LifetimeProcess<
  T extends LifetimeProcessData = LifetimeProcessData
> extends ColonySubProcess<T> {
  constructor(proc: SerializedProcess, kernel: Kernel) {
    super(proc, kernel);

    this.colony?.census.addCreep(
      this.data.creep,
      this.type as LifetimeProcessType
    );
  }

  /** Get the creep for this lifetime process */
  public creep(): Creep | undefined {
    return Game.creeps[this.data.creep];
  }

  /** Creep action tasks (like MOVE) may call this to see if it should continue */
  public validateTask(taskType: ProcessType): boolean {
    return true;
  }

  /** Called before spawning a creep, meant to be overridden */
  protected shouldUseSpawn(spawn: StructureSpawn): boolean {
    return true;
  }

  /**
   * Remove creep from census upon death
   *
   * TODO: Handle avoiding the current room if died by hostiles?
   */
  protected handleCreepDeath() {
    this.colony?.census.removeCreep(
      this.data.creep,
      this.type as LifetimeProcessType
    );
  }
}
