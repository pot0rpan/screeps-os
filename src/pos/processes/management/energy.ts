import { config } from 'config';
import { cacheInHeap } from 'utils/cache';
import { packId } from 'utils/packrat';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';
import { SourceProcessData } from '../colony/source';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';

export interface EnergyManagementProcessData extends ColonySubProcessData {
  /** Names of transporters */
  transporters: string[];
}

/** Handles spawning just enough transporters to empty sources */
export class EnergyManagementProcess extends ColonySubProcess {
  type: ProcessType = 'ENERGY_MGMT';
  data: EnergyManagementProcessData | undefined;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.data
    ) {
      this.complete = true;
      return;
    }

    for (const source of this.colony.sources) {
      this.kernel.spawnProcessIfNotExists<SourceProcessData>(
        'SOURCE',
        'SOURCE-' + packId(source.id),
        config.priority.SOURCE,
        { colonyProcess: this.name, creeps: [], source: packId(source.id) }
      );
    }

    if (!this.data.transporters) this.data.transporters = [];

    // Remove dead creeps
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    console.log(this.workRate(), this.maxHarvestedPerTick());

    if (this.workRate() < this.maxHarvestedPerTick()) {
      const creepName = this.spawnCreep(
        this.name,
        'transporter',
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 2,
        this.name
      );

      if (creepName) {
        this.data.transporters.push(creepName);
        this.kernel.spawnProcess<LifetimeTransporterProcessData>(
          'TRANSPORTER',
          'lifetime-' + creepName,
          config.priority.TRANSPORTER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name);
    }
  }

  /** Returns the number of energy our creeps can transport from sources per tick,
   * accounting for distance to bunker center
   */
  private workRate(): number {
    const totalCarry = this.data!.transporters!.reduce(
      (carry, creepName) =>
        carry +
        Game.creeps[creepName].getActiveBodyparts(CARRY) * CARRY_CAPACITY,
      0
    );

    const center =
      this.colony!.roomPlanner.bunkerCenter ||
      new RoomPosition(25, 25, this.colony!.roomName);

    const totalDistance = cacheInHeap(
      this.name + '_sourceDistance_' + center,
      () =>
        this.colony!.sources.reduce(
          (distance, source) =>
            distance +
            center.findPathTo(source, { range: 1, ignoreCreeps: true }).length,
          0
        )
    );

    return totalCarry / (totalDistance * 2);
  }

  /** Returns the max amount of energy we can extract from all sources per tick */
  private maxHarvestedPerTick(): number {
    return (
      this.colony!.sources.reduce(
        (energy, source) => energy + source.energyCapacity,
        0
      ) / ENERGY_REGEN_TIME
    );
  }
}
