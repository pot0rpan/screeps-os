import { Kernel } from 'pos/os/Kernel';
import { json, ex, getUsername } from 'utils';
import { ErrorMapper } from 'utils/ErrorMapper';
import { generatePixel } from 'utils/pixel';

import 'prototypes/Creep';
import 'prototypes/Room';
import 'prototypes/RoomPosition';
import 'prototypes/RoomVisual';
import 'prototypes/Structure';

import 'utils/Traveler';
import { exportStats } from 'utils/stats';
import { Cli } from 'classes/Cli';

import 'utils/client-hacks/injectCreepSay';

declare global {
  namespace NodeJS {
    interface Global {
      kernel: Kernel;
      json(object: Object): string;
      ex(object: Object): void;
      cli: Cli;
    }
  }

  interface Memory {
    username?: string;
  }
}

global.json = json;
global.ex = ex;
global.cli = Cli;

const kernel = (global.kernel = new Kernel());

export const loop = ErrorMapper.wrapLoop(() => {
  console.log('Tick: ' + Game.time);

  if (Game.cpu.bucket < Game.cpu.limit) {
    console.log('Bucket dangerously low, skipping tick');
    return;
  }

  const start = Game.cpu.getUsed();

  if (!Memory.username) Memory.username = getUsername();

  kernel.init();
  kernel.setCpuLimit();

  while (kernel.underLimit() && kernel.needsToRun()) {
    kernel.runProcess();
  }

  kernel.cleanup();

  kernel.logger.debug(
    'Main loop CPU:',
    (Game.cpu.getUsed() - start).toFixed(2)
  );

  exportStats(kernel);

  generatePixel();
});
