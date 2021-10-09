import { Process } from 'pos/Process';
import { ProcessData } from '.';

export interface ColonyProcessData extends ProcessData {
  roomName: string;
}

export class ColonyProcess extends Process {
  data: ColonyProcessData = { roomName: '' };

  run() {
    // Abandon lost colonies
    if (!Game.rooms[this.data.roomName]) {
      this.complete = true;
      return;
    }

    // TODO: Spawn processes like spawning, sources, etc
  }
}

export interface ColonySubProcessData extends ProcessData {
  colonyProcess: string;
}

export class ColonySubProcess extends Process {
  data: ColonySubProcessData = { colonyProcess: '' };

  getColonyProcess(): ColonyProcess | undefined {
    return this.kernel.getProcess(this.data.colonyProcess) as ColonyProcess;
  }
}
