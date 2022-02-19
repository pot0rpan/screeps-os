import { Process } from 'pos/os/Process';

export const logReturn = (
  target: Process,
  propertyKey: string,
  descriptor: PropertyDescriptor
) => {
  const originalMethod = descriptor.value;

  descriptor.value = function (...args: any[]) {
    const result = originalMethod.apply(this, args);

    console.log(target + '.' + propertyKey + '():', result);

    if (typeof result === 'object') {
      console.log(JSON.stringify(result, null, 2));
    }

    return result;
  };
};
