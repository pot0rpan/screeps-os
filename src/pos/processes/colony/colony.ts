import { Colony } from 'classes/Colony';
import { Process } from 'pos/os/Process';
import { ProcessData, ProcessType } from '..';
import { SourceProcessData } from './source';
import { SpawnQueueProcessData } from './spawnQueue';
import { packId } from 'utils/packrat';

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
      this.priority - 10,
      {
        colonyProcess: this.name,
      }
    );

    for (const source of this.colony.sources)
      this.kernel.spawnProcessIfNotExists<SourceProcessData>(
        'SOURCE',
        'SOURCE-' + packId(source.id),
        this.priority - 10,
        { colonyProcess: this.name, creeps: [], source: packId(source.id) }
      );
  }
}

export interface ColonySubProcessData extends ProcessData {
  colonyProcess: string;
}

export class ColonySubProcess extends Process {
  data: ColonySubProcessData | undefined;

  getColonyProcess(): ColonyProcess | undefined {
    if (!this.data) return;
    return this.kernel.getProcess(this.data.colonyProcess) as ColonyProcess;
  }
}
