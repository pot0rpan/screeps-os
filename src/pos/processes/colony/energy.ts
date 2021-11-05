import { config } from 'config';
import { packId } from 'utils/packrat';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { SourceProcessData } from './source';
import { ControllerManagementProcessData } from './controller';
import { ConstructionManagementProcessData } from './construction';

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
  }
}
