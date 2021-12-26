import { config } from 'config';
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
          config.priority.COLONY,
          { roomName: room.name }
        );
      }
    });

    this.kernel.spawnProcessIfNotExists(
      'CREEP_MGMT',
      'CREEP_MGMT',
      config.priority.CREEP_MGMT,
      {}
    );

    this.kernel.spawnProcessIfNotExists(
      'EMPIRE',
      'EMPIRE',
      config.priority.EMPIRE,
      {}
    );

    this.complete = true;
  }
}
