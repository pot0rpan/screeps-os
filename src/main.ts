import { Kernel } from 'os/Kernel';
import { ErrorMapper } from 'utils/ErrorMapper';

declare global {
  interface Memory {
    uuid: number;
    log: any;
  }

  namespace NodeJS {
    interface Global {}
  }
}

const kernel = new Kernel();

export const loop = ErrorMapper.wrapLoop(() => {
  console.log(`Current game tick is ${Game.time}`);

  while (kernel.underLimit() && kernel.needsToRun()) {
    kernel.runProcess();
  }

  kernel.cleanup();
});
