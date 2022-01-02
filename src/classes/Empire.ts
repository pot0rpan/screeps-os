import { Kernel } from 'pos/os/Kernel';
import { isMyRoom } from 'utils/room';
import { BUDGET_PRIORITY_NORMAL } from './Budget';
import { Colony } from './Colony';

export class Empire {
  private kernel: Kernel;
  private _colonies: { [roomName: string]: Colony } = {};

  constructor(kernel: Kernel) {
    this.kernel = kernel;

    // Create new Colony objects from colony room names in memory
    if (!Object.keys(Memory.POS.colonies ?? {}).length) {
      // First tick of new game
      _.filter(Game.rooms, isMyRoom).forEach(room => {
        this.initializeColonyMemory(room.name);
      });
    }

    for (const roomName in Memory.POS.colonies) {
      this.addColony(roomName);
    }
  }

  private initializeColonyMemory(roomName: string): void {
    Memory.POS.colonies[roomName] = {
      rcls: [Game.time],
      spawnQueue: [],
      linkQueue: [],
      plans: {},
      plansRcl: {},
      budget: {
        CONSTRUCTION: BUDGET_PRIORITY_NORMAL,
        CONTROLLER: BUDGET_PRIORITY_NORMAL,
        DEFENSE: BUDGET_PRIORITY_NORMAL,
      },
      budgetMod: 1,
      outposts: [],
      squads: {},
    };
  }

  public get colonies(): string[] {
    return Object.keys(this._colonies);
  }

  public getColony(roomName: string): Colony | undefined {
    return this._colonies[roomName];
  }

  public addColony(roomName: string): void {
    this._colonies[roomName] = new Colony(roomName, this, this.kernel);
    if (!Memory.POS.colonies[roomName]) {
      this.initializeColonyMemory(roomName);
    }
  }

  public removeColony(roomName: string): void {
    delete this._colonies[roomName];
    delete Memory.POS.colonies[roomName];
  }
}
