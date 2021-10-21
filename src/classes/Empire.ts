import { isMyRoom } from 'utils/room';
import { Colony } from './Colony';

export class Empire {
  private _colonies: { [roomName: string]: Colony } = {};

  constructor() {
    // Create new Colony objects from colony room names in memory
    if (!Object.keys(Memory.POS.colonies ?? {}).length) {
      // First tick of new game
      _.filter(Game.rooms, isMyRoom).forEach(room => {
        Memory.POS.colonies[room.name] = { rcls: [Game.time], spawnQueue: [] };
      });
    }

    for (const roomName in Memory.POS.colonies) {
      this.addColony(roomName);
    }
  }

  public getColony(roomName: string): Colony | undefined {
    return this._colonies[roomName];
  }

  public addColony(roomName: string): void {
    this._colonies[roomName] = new Colony(roomName, this);
    if (!Memory.POS.colonies[roomName]) {
      Memory.POS.colonies[roomName] = { rcls: [Game.time], spawnQueue: [] };
    }
  }

  public removeColony(roomName: string): void {
    delete this._colonies[roomName];
    delete Memory.POS.colonies[roomName];
  }
}
