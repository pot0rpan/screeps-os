export class Cli {
  public static rclTicks(roomName: string): string {
    const rcls = Memory.POS.colonies[roomName]?.rcls.slice();
    if (!rcls) return 'Invalid room';

    const first = rcls[0];

    const data: { tick: number; fromFirst: number; fromPrevious: number }[] = [
      { tick: first, fromFirst: 0, fromPrevious: 0 },
    ];

    let prev = first;
    for (let i = 1; i < rcls.length; i++) {
      data.push({
        tick: rcls[i],
        fromFirst: rcls[i] - first,
        fromPrevious: rcls[i] - prev,
      });
      prev = rcls[i];
    }

    const rows: string[] = [
      `<span style="width: 6rem">RCL</span><span style="width: 12rem">From Previous</span><span style="width: 12rem">From First</span><span>Tick</span>`,
    ];

    for (let i = 0; i < data.length; i++) {
      const ticks = data[i];
      rows.push(
        `<span style="width: 6rem">${i + 1}</span><span style="width: 12rem">${
          ticks.fromPrevious
        }</span><span style="width: 12rem">${ticks.fromFirst}</span><span>${
          ticks.tick
        }</span>`
      );
    }

    return rows.join('<br>');
  }
}
