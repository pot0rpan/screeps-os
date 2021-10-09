import { ErrorMapper } from 'utils/ErrorMapper';
import { Kernel } from 'pos/Kernel';

declare global {
  interface Memory {}

  namespace NodeJS {
    interface Global {}
  }
}

const kernel = new Kernel();

export const loop = ErrorMapper.wrapLoop(() => {
  console.log(`Current game tick is ${Game.time}`);

  while (kernel.underLimit() && kernel.needsToRun()) {
    console.log(kernel.runProcess());
  }

  kernel.cleanup();
});
