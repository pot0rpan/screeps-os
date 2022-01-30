import { config } from 'config';
import { Process } from 'pos/os/Process';
import { ProcessType } from '..';

export class EmpireProcess extends Process {
  type: ProcessType = 'EMPIRE';

  run() {
    this.kernel.spawnProcessIfNotExists(
      'MARKET',
      'MARKET',
      config.priority.MARKET,
      {}
    );

    this.kernel.spawnProcessIfNotExists(
      'EXPANSION',
      'EXPANSION',
      config.priority.EXPANSION,
      {}
    );
  }
}
