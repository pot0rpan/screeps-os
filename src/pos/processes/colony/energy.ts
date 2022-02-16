import { config } from 'config';
import { packId, packPos } from 'utils/packrat';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { SourceProcessData } from './source';
import { ControllerManagementProcessData } from './controller';
import { ConstructionManagementProcessData } from './construction';
import { LifetimeFillerProcessData } from '../lifetime/filler';
import { ReservationManagementProcessData } from './reservation';
import { LifetimeOperatorProcessData } from '../lifetime/operator';

export interface EnergyManagementProcessData extends ColonySubProcessData {
  /** Names of filler creeps */
  fillers: string[];

  /** Names of operator creeps */
  operators: string[];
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
    let sources = this.colony.sources;

    // Only start with closest source to get a first harvester and transporter combo going right away
    if (
      this.colony.rcl <= 1 &&
      sources.length &&
      !this.colony.census.get().TRANSPORTER.length
    ) {
      sources = [
        _.min(sources, source => source.pos.getRangeTo(this.colony!.spawns[0])),
      ];
    }

    for (const source of sources) {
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
      {
        colonyProcess: this.data.colonyProcess,
        builders: [],
        towers: [],
        guards: [],
      }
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
    this.data.operators = (this.data.operators || []).filter(
      name => Game.creeps[name]
    );

    // Spawn fillers if needed
    this.handleSpawningFillers();

    this.handleSpawningOperators();
  }

  private handleSpawningFillers() {
    if (this.colony!.rcl < 2 || !this.colony!.storage) {
      this.colony!.removeFromSpawnQueue(this.name + 'filler');
      return;
    }

    if (this.fillerCarryPartsNeeded()) {
      const creepName = this.spawnCreep(
        this.name + 'filler',
        'F',
        'transporter',
        this.priority - 2 - this.data.fillers.length,
        this.name,
        {
          tier:
            this.colony!.rcl >= config.constructionRcls[STRUCTURE_ROAD]
              ? 0
              : -1,
        }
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

  private fillerCarryPartsNeeded(): boolean {
    if (!this.data.fillers.length) {
      return true;
    }

    if (
      this.data.fillers.find(
        name =>
          (Game.creeps[name]?.ticksToLive || Infinity) <
          Game.creeps[name]?.getSpawnTime()
      )
    ) {
      return true;
    }

    return false;
  }

  private handleSpawningOperators() {
    const haveOperator = this.data.operators.some(name => {
      const creep = Game.creeps[name];
      if (creep.spawning) return true;
      if (creep.ticksToLive! > creep.getSpawnTime()) return true;
      return false;
    });

    if (
      this.colony!.rcl < 5 ||
      haveOperator ||
      !this.colony!.centerLink?.isActive()
    ) {
      this.colony!.removeFromSpawnQueue(this.name + 'operator');
      return;
    }

    const creepName = this.spawnCreep(
      this.name + 'operator',
      'O',
      'operator',
      this.priority - 2,
      this.name,
      { limit: [CARRY, 16] }
    );

    if (creepName) {
      this.data.operators.push(creepName);
      this.kernel.spawnProcess<LifetimeOperatorProcessData>(
        'OPERATOR',
        'lifetime-' + creepName,
        config.priority.OPERATOR,
        {
          creep: creepName,
          colonyProcess: this.data.colonyProcess,
        },
        this.name
      );
    }
  }
}
