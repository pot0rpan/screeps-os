import { Process } from 'pos/os/Process';

export const profile = (
  target: Process,
  propertyKey: string,
  descriptor: PropertyDescriptor
) => {
  const originalMethod = descriptor.value;

  descriptor.value = function (...args: any[]) {
    const cpu = Game.cpu.getUsed();

    const result = originalMethod.apply(this, args);

    console.log(
      target +
        '.' +
        propertyKey +
        '() CPU ' +
        (Game.cpu.getUsed() - cpu).toFixed(3)
    );

    return result;
  };
};
