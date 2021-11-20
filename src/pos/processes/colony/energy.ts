import { config } from 'config';
import { packId, packPos } from 'utils/packrat';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { SourceProcessData } from './source';
import { ControllerManagementProcessData } from './controller';
import { ConstructionManagementProcessData } from './construction';
import { LifetimeFillerProcessData } from '../lifetime/filler';
import { ReservationManagementProcessData } from './reservation';

export interface EnergyManagementProcessData extends ColonySubProcessData {
  /** Names of filler creeps */
  fillers: string[];
}

export class EnergyManagementProcess extends ColonySubProcess<EnergyManagementProcessData> {
  type: ProcessType = 'ENERGY_MGMT';

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (!colonyProcess || colonyProcess!.complete || !this.colony) {
      this.complete = true;
      return;
    }

    // Spawn child processes
    for (const source of this.colony.sources) {
      this.kernel.spawnProcessIfNotExists<SourceProcessData>(
        'SOURCE',
        'SOURCE-' + packId(source.id),
        config.priority.SOURCE,
        {
          colonyProcess: this.data.colonyProcess,
          harvesters: [],
          transporters: [],
          source: packId(source.id),
          sourcePos: packPos(source.pos),
        }
      );
    }

    this.kernel.spawnProcessIfNotExists<ConstructionManagementProcessData>(
      'CONSTRUCTION_MGMT',
      this.name + '-CONSTRUCTION_MGMT',
      config.priority.CONSTRUCTION_MGMT,
      { colonyProcess: this.data.colonyProcess, builders: [], towers: [] }
    );

    this.kernel.spawnProcessIfNotExists<ControllerManagementProcessData>(
      'CONTROLLER_MGMT',
      this.name + '-CONTROLLER_MGMT',
      config.priority.CONTROLLER_MGMT,
      {
        colonyProcess: this.data.colonyProcess,
        upgraders: [],
        transporters: [],
      }
    );

    // Spawn remote controller processes for each outpost
    for (const roomName of this.colony.outpostNames) {
      this.kernel.spawnProcessIfNotExists<ReservationManagementProcessData>(
        'RESERVATION_MGMT',
        this.name + '-' + roomName + '-RESERVATION_MGMT',
        config.priority.RESERVATION_MGMT,
        {
          colonyProcess: this.data.colonyProcess,
          reservers: [],
          roomName,
        }
      );
    }

    // Remove dead creeps
    this.data.fillers = this.data.fillers.filter(name => Game.creeps[name]);

    // Spawn fillers if needed
    this.handleSpawningFillers();
  }

  private handleSpawningFillers() {
    if (
      this.colony!.rcl < 4 ||
      !(this.colony!.storage instanceof StructureStorage)
    ) {
      this.colony!.removeFromSpawnQueue(this.name + 'filler');
      return;
    }

    const carryPartsRemaining = this.fillerCarryPartsNeeded();

    if (carryPartsRemaining > 0) {
      const creepName = this.spawnCreep(
        this.name + 'filler',
        'filler',
        'transporter',
        this.priority - 2 - this.data.fillers.length,
        this.name,
        [CARRY, carryPartsRemaining]
      );

      if (creepName) {
        this.data.fillers.push(creepName);
        this.kernel.spawnProcess<LifetimeFillerProcessData>(
          'FILLER',
          'lifetime-' + creepName,
          config.priority.FILLER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
          },
          this.name
        );
      }
    } else {
      this.colony!.removeFromSpawnQueue(this.name + 'filler');
    }
  }

  private fillerCarryPartsNeeded(): number {
    // TODO: Do better
    if (
      this.colony!.storage instanceof StructureStorage &&
      !this.data.fillers.length
    ) {
      return Number.MAX_SAFE_INTEGER;
    }

    return 0;
  }
}
