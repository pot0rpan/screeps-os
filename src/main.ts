import { Kernel } from 'pos/os/Kernel';
import { json, ex, getUsername } from 'utils';
import { ErrorMapper } from 'utils/ErrorMapper';

import 'prototypes/Creep';
import 'prototypes/Room';
import 'prototypes/RoomPosition';
import 'prototypes/RoomVisual';
import 'prototypes/Structure';

import 'utils/Traveler';

declare global {
  namespace NodeJS {
    interface Global {
      kernel: Kernel;
      json(object: Object): string;
      ex(object: Object): void;
    }
  }

  interface Memory {
    username?: string;
  }
}

global.json = json;
global.ex = ex;

const kernel = (global.kernel = new Kernel());

export const loop = ErrorMapper.wrapLoop(() => {
  console.log(`Current game tick is ${Game.time}`);

  const start = Game.cpu.getUsed();

  if (!Memory.username) Memory.username = getUsername();

  kernel.setCpuLimit();

  while (kernel.underLimit() && kernel.needsToRun()) {
    kernel.runProcess();
  }

  kernel.cleanup();

  kernel.logger.debug(
    'Main loop CPU:',
    (Game.cpu.getUsed() - start).toFixed(2)
  );
});
