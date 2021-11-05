import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeHarvesterProcessData } from '../lifetime/harvester';
import { packPos, unpackId } from 'utils/packrat';
import { config } from 'config';
import { cacheInTick } from 'utils/cache';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { carryPartsNeeded } from 'utils/calculations/transportation';

export interface SourceProcessData extends ColonySubProcessData {
  /** Packed source ID */
  source: string;

  /** Harvester creep names */
  harvesters: string[];

  /** Transporter creep names */
  transporters: string[];
}

export class SourceProcess extends ColonySubProcess {
  type: ProcessType = 'SOURCE';
  data: SourceProcessData | undefined;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (!colonyProcess || colonyProcess!.complete || !colonyProcess.colony) {
      this.complete = true;
      return;
    }

    // End process if no data
    if (!this.data) {
      this.complete = true;
      return;
    }

    const source = Game.getObjectById(unpackId<Source>(this.data.source));

    // Probably just lost room vision, wait
    if (!source) {
      return;
    }

    // Remove dead creeps
    this.data.harvesters = this.data.harvesters.filter(
      name => Game.creeps[name]
    );
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    const harvestPartsRemaining = this.harvestPartsNeeded(source);

    // Spawn more harvesters if needed,
    // but make sure there are enough open spots around it
    if (
      harvestPartsRemaining > 0 &&
      this.data.harvesters.length < source.pos.getAdjacentPositions(1).length
    ) {
      const creepName = this.spawnCreep(
        this.name + 'harvester',
        'harvester-' + this.data.source,
        'harvester',
        config.priority.HARVESTER - this.data.harvesters.length * 2,
        this.name,
        [WORK, harvestPartsRemaining]
      );

      if (creepName) {
        this.data.harvesters.push(creepName);
        this.kernel.spawnProcess<LifetimeHarvesterProcessData>(
          'HARVESTER',
          'lifetime-' + creepName,
          config.priority.HARVESTER,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
            source: this.data.source,
            sourcePos: packPos(source.pos),
          },
          this.name
        );
      }
    }

    const carryPartsRemaining = this.carryPartsNeeded(
      Math.min(this.harvestRate(), this.maxHarvestRate(source)),
      this.data.transporters,
      this.colony!.roomPlanner.bunkerCenter ||
        new RoomPosition(25, 25, this.colony!.roomName),
      source
    );

    // Spawn more transporters if needed
    if (carryPartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'transporter-' + this.data.source,
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 2,
        this.name,
        [CARRY, carryPartsRemaining]
      );

      if (creepName) {
        this.data.transporters.push(creepName);
        this.kernel.spawnProcess<LifetimeTransporterProcessData>(
          'TRANSPORTER',
          'lifetime-' + creepName,
          config.priority.TRANSPORTER,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
            targetType: 'source',
            sourceId: this.data.source,
          },
          this.name
        );
      }
    }
  }

  /** Calculates the energy/tick that our creeps are actually extracting from this source */
  private harvestRate(): number {
    return cacheInTick(this.name + '_sourceHarvestRate', () =>
      _.sum(
        this.data!.harvesters,
        name => Game.creeps[name].getActiveBodyparts(WORK) * HARVEST_POWER
      )
    );
  }

  /** Calculates max energy/tick we could potentially extract from this source */
  private maxHarvestRate(source: Source): number {
    return source.energyCapacity / ENERGY_REGEN_TIME;
  }

  private harvestPartsNeeded(source: Source): number {
    return (
      Math.ceil(
        (this.maxHarvestRate(source) - this.harvestRate()) / HARVEST_POWER
      ) + 1
    );
  }
}
