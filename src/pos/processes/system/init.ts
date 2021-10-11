import { Process } from 'pos/os/Process';
import { isMyRoom } from 'utils/room';
import { ProcessType } from '..';
import { ColonyProcessData } from '../colony/colony';

/** Init only runs once per global reset as first process */
export class InitProcess extends Process {
  type: ProcessType = 'INIT';
  priority = 99;

  run() {
    _.forEach(Game.rooms, room => {
      if (isMyRoom(room)) {
        this.kernel.data.empire.addColony(room.name);

        this.kernel.spawnProcessIfNotExists<ColonyProcessData>(
          'COLONY',
          'COLONY-' + room.name,
          90,
          { roomName: room.name }
        );
      }
    });

    this.complete = true;
  }
}
