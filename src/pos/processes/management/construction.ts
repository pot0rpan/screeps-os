import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from '../colony/colony';
import { LifetimeBuilderProcessData } from '../lifetime/builder';

export interface ConstructionManagementProcessData
  extends ColonySubProcessData {
  /** Names of builder creeps */
  builders: string[];

  /** Packed tower IDs */
  towers: string[];

  /** Name of a creep we have in the spawn queue */
  nextName?: string;
}

/** Handles base planning, construction, and repairs */
export class ConstructionManagementProcess extends ColonySubProcess {
  type: ProcessType = 'CONSTRUCTION_MGMT';
  data: ConstructionManagementProcessData | undefined;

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

    // Remove dead creeps
    this.data.builders = this.data.builders.filter(name => Game.creeps[name]);

    if (this.shouldSpawnBuilder()) {
      const creepName = this.spawnCreep(
        this.name,
        'builder',
        'builder',
        this.priority - 2 - this.data.builders.length,
        this.name
      );

      if (creepName) {
        this.data.builders.push(creepName);
        this.kernel.spawnProcess<LifetimeBuilderProcessData>(
          'BUILDER',
          'lifetime-' + creepName,
          this.priority - 2,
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

  private shouldSpawnBuilder(): boolean {
    const rcl = this.room()?.controller?.level ?? 0;
    if (rcl < 2) return false;

    return (
      Math.min(2, this.room()!.findConstructionSites().length) -
        this.data!.builders.length >
      0
    );
  }
}
