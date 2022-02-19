let tickTotals: { [key: string]: number };
let tickTotalsTick = 0;

export const profile = (
  target: Object,
  propertyKey: string,
  descriptor: PropertyDescriptor
) => {
  const originalMethod = descriptor.value;

  descriptor.value = function (...args: any[]) {
    if (tickTotalsTick !== Game.time) {
      tickTotals = {};
      tickTotalsTick = Game.time;
    }

    const cpu = Game.cpu.getUsed();

    const result = originalMethod.apply(this, args);

    const used = Game.cpu.getUsed() - cpu;
    const key = '' + target + propertyKey;

    if (!tickTotals[key]) tickTotals[key] = 0;
    tickTotals[key] += used;
    console.log(
      target + '.' + propertyKey + '() CPU:',
      used.toFixed(3),
      'Total:',
      tickTotals[key].toFixed(3)
    );

    return result;
  };
};
