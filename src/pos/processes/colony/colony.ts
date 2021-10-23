import {
  Colony,
  SPAWN_STATE_NOT_FOUND,
  SPAWN_STATE_SPAWNING,
} from 'classes/Colony';
import { Process, SerializedProcess } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { SpawnQueueProcessData } from './spawnQueue';
import { Kernel } from 'pos/os/Kernel';
import { EnergyManagementProcessData } from '../management/energy';
import { ControllerManagementProcessData } from '../management/controller';
import { CreepType } from 'classes/CreepBuilder';
import { ConstructionManagementProcessData } from '../management/construction';
import { config } from 'config';

export interface ColonyProcessData extends ProcessData {
  roomName: string;
}

export class ColonyProcess extends Process {
  type: ProcessType = 'COLONY';
  data: ColonyProcessData | undefined;
  colony: Colony = null!;

  private abandon(): void {
    if (this.data) {
      this.kernel.data.empire.removeColony(this.data.roomName);
    }
    this.complete = true;
  }

  run() {
    if (!this.data || !Game.rooms[this.data!.roomName]) {
      return this.abandon();
    }

    // Make sure the colony class exists
    if (!this.colony) {
      const colony = this.kernel.data.empire.getColony(this.data.roomName);

      if (!colony) return this.abandon();
      this.colony = colony;
    }

    // Spawn other processes
    this.kernel.spawnProcessIfNotExists<SpawnQueueProcessData>(
      'SPAWN_QUEUE',
      'SPAWN_QUEUE-' + this.name,
      config.priority.SPAWN_QUEUE,
      {
        colonyProcess: this.name,
      }
    );

    this.kernel.spawnProcessIfNotExists<EnergyManagementProcessData>(
      'ENERGY_MGMT',
      this.name + '-ENERGY_MGMT',
      config.priority.ENERGY_MGMT,
      { colonyProcess: this.name, transporters: [] }
    );

    this.kernel.spawnProcessIfNotExists<ConstructionManagementProcessData>(
      'CONSTRUCTION_MGMT',
      this.name + '-CONSTRUCTION_MGMT',
      config.priority.CONSTRUCTION_MGMT,
      { colonyProcess: this.name, builders: [], towers: [] }
    );

    this.kernel.spawnProcessIfNotExists<ControllerManagementProcessData>(
      'CONTROLLER_MGMT',
      this.name + '-CONTROLLER_MGMT',
      config.priority.CONTROLLER_MGMT,
      { colonyProcess: this.name, upgraders: [] }
    );
  }
}

export interface ColonySubProcessData extends ProcessData {
  /** Parent colony process */
  colonyProcess: string;

  /** Map of creep names currently in spawn queue for this process */
  _spawning?: { [key: string]: string };
}

export class ColonySubProcess extends Process {
  data: ColonySubProcessData | undefined;
  type: ProcessType = 'COLONY';

  _colony?: Colony;

  constructor(proc: SerializedProcess, kernel: Kernel) {
    super(proc, kernel);
  }

  get colony(): Colony | undefined {
    if (!this._colony) {
      this._colony = this.getColonyProcess()?.colony;
    }
    return this._colony;
  }

  getColonyProcess(): ColonyProcess | undefined {
    if (!this.data) return;
    return this.kernel.getProcess(this.data.colonyProcess) as ColonyProcess;
  }

  room(): Room | undefined {
    const colony = this.colony;
    if (!colony) return;
    return Game.rooms[colony.roomName];
  }

  /** Returns creep name once spawning starts, otherwise false */
  public spawnCreep(
    key: string,
    baseName: string,
    type: CreepType,
    priority: number,
    suspendProc: string
  ): string | false {
    if (!this.colony || !this.data) return false;

    const spawnState = this.colony.checkSpawnQueue(key);

    // If not queued, queue it
    if (spawnState === SPAWN_STATE_NOT_FOUND) {
      global.kernel.logger.debug(
        this,
        'adding',
        type,
        'to spawn queue, key:',
        key
      );

      const creepName = this.colony.roomName + baseName + (Game.time % 10000);

      this.colony.addToSpawnQueue(key, type, creepName, priority, suspendProc);

      if (!this.data._spawning) this.data._spawning = {};
      this.data._spawning[key] = creepName;

      return false;
    }

    // Queued, check if waiting or spawning
    if (spawnState === SPAWN_STATE_SPAWNING) {
      const creepName = this.data._spawning?.[key];
      if (creepName) {
        global.kernel.logger.debug(
          this,
          creepName,
          'is spawning, ready to start lifetime process'
        );
        delete this.data._spawning![key];
        return creepName;
      }
    }

    // SPAWN_STATE_WAIT: in queue, not spawning yet
    return false;
  }
}
