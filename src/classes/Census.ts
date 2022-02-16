import { Kernel } from 'pos/os/Kernel';
import { LifetimeProcessType } from 'pos/processes';
import { ColonyProcessData } from 'pos/processes/colony/colony';
import { LifetimeProcessData } from 'pos/processes/lifetime/Lifetime';
import { Colony } from './Colony';

type CensusData = { [type in LifetimeProcessType]: string[] };

export class Census {
  private colony: Colony;
  private kernel: Kernel;
  private creeps!: CensusData;

  constructor(colony: Colony, kernel: Kernel) {
    this.colony = colony;
    this.kernel = kernel;

    this.rebuildCensus();
  }

  public addCreep(creepName: string, type: LifetimeProcessType): void {
    if (!this.creeps[type]) {
      this.creeps[type] = [];
    }
    if (!this.creeps[type]!.includes(creepName)) {
      this.creeps[type]!.push(creepName);
    }
  }

  public removeCreep(creepName: string, type: LifetimeProcessType): void {
    if (this.creeps[type]?.includes(creepName)) {
      this.creeps[type] = this.creeps[type]!.filter(name => name !== creepName);
    }
  }

  /** Loop through living creeps and add to this.creeps if they're from this colony */
  private rebuildCensus(): void {
    this.creeps = {
      ASSASSIN: [],
      GUARD: [],
      BUILDER: [],
      DEFENDER: [],
      FILLER: [],
      HARVESTER: [],
      MINERAL_HARVESTER: [],
      MASON: [],
      OPERATOR: [],
      RESERVER: [],
      SCOUT: [],
      TRANSPORTER: [],
      UPGRADER: [],
      ALCHEMIST: [],
    };

    for (const name in Game.creeps) {
      const creepLifetimeProc = this.kernel.getProcess<LifetimeProcessData>(
        'lifetime-' + name
      );

      if (creepLifetimeProc) {
        if (
          this.kernel.getProcess<ColonyProcessData>(
            creepLifetimeProc.data.colonyProcess
          )?.data.roomName === this.colony.roomName
        ) {
          this.addCreep(name, creepLifetimeProc.type as LifetimeProcessType);
        }
      }
    }
  }

  public get(): CensusData {
    return this.creeps;
  }
}
