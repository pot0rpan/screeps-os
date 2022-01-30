import { Kernel } from 'pos/os/Kernel';
import { SerializedProcess } from 'pos/os/Process';
import { packId } from 'utils/packrat';
import { LifetimeProcessType, ProcessType } from '..';
import { GetBoostedProcessData } from '../actions/getBoosted';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';

export interface LifetimeProcessData extends ColonySubProcessData {
  /** Creep name */
  creep: string;
}

export abstract class LifetimeProcess<
  T extends LifetimeProcessData = LifetimeProcessData
> extends ColonySubProcess<T> {
  private needToBoost = true;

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

  protected handleBoosting(): boolean {
    if (!this.needToBoost) return false;
    const creep = this.creep();
    if (!creep) return false;

    const boostRequests = this.colony?.alchemy
      .getBoostQueue()
      .filter(req => req.creep === creep.name);

    if (!boostRequests?.length) {
      this.needToBoost = false;
      return false;
    }

    for (const req of boostRequests) {
      if (!req.lab) continue;

      const lab = Game.getObjectById(req.lab);

      if (
        !lab ||
        lab.store.getUsedCapacity(req.compound) < req.amount ||
        lab.store.getUsedCapacity(RESOURCE_ENERGY) <
          (req.amount / LAB_BOOST_MINERAL) * LAB_BOOST_ENERGY
      ) {
        continue;
      }

      // We have a lab that's ready to boost us now
      this.fork<GetBoostedProcessData>(
        'GET_BOOSTED',
        this.name + '-BOOST',
        this.priority - 2,
        { creep: creep.name, lab: packId(lab.id) }
      );
      return true;
    }

    // We have boost requests for this creep, but waiting on labs to get filled probably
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
