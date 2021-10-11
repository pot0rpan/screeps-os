import { Kernel } from 'pos/os/Kernel';
import { json, ex } from 'utils';
import { ErrorMapper } from 'utils/ErrorMapper';

import 'prototypes/RoomPosition';

declare global {
  namespace NodeJS {
    interface Global {
      json(object: Object): string;
      ex(object: Object): void;
    }
  }
}

global.json = json;
global.ex = ex;

const kernel = new Kernel();

export const loop = ErrorMapper.wrapLoop(() => {
  console.log(`Current game tick is ${Game.time}`);

  while (kernel.underLimit() && kernel.needsToRun()) {
    kernel.runProcess();
  }

  kernel.cleanup();
});
