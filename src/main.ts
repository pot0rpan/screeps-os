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
import { MemHack } from 'utils/MemHack';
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

export const loop = ErrorMapper.wrapLoop(() => {
  console.log('Tick: ' + Game.time);

  if (Game.cpu.bucket < Game.cpu.limit) {
    console.log('Bucket dangerously low, skipping tick');
    return;
  }

  MemHack.pretick();

  const start = Game.cpu.getUsed();

  if (!global.kernel) {
    global.kernel = new Kernel();
  }

  const kernel = global.kernel;

  if (!Memory.username) Memory.username = getUsername();

  kernel.init();
  kernel.setCpuLimit();

  while (kernel.underLimit() && kernel.needsToRun()) {
    kernel.runProcess();
  }

  kernel.cleanup();

  exportStats(kernel);

  generatePixel();

  kernel.logger.info('Main loop CPU:', (Game.cpu.getUsed() - start).toFixed(2));
});
