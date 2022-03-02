import { formatBytes } from 'utils';
import { getHeapCache } from 'utils/cache';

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

    const rows: any[] = data.map((d, i) => [
      i + 1,
      d.fromPrevious,
      d.fromFirst,
      d.tick,
    ]);

    rows.push(['current', Game.time - prev, Game.time - first, Game.time]);

    return table(rows, ['RCL', 'From previous', 'From first', 'Tick']);
  }

  /**
   * **Wipes ALL Memory**, it will then be rebuilt from scratch next tick.
   * Should be called _after_ respawning to start fresh.
   */
  public static respawn(): string {
    // @ts-ignore
    delete Memory.POS;
    Game.cpu.halt?.();
    return 'Memory will be initialized next tick';
  }

  public static spawnStats(colonyRoom: string): string {
    const colony = global.kernel.data.empire.getColony(colonyRoom);
    if (!colony) return 'Colony not found';

    const maxSpawnTime = colony.spawns.length * CREEP_LIFE_TIME;
    const currentSpawnTime =
      _.sum(
        _.flatten(Object.values(colony.census.get())),
        name => Game.creeps[name].body.length
      ) * CREEP_SPAWN_TIME;

    const percentUsed = Math.round((currentSpawnTime / maxSpawnTime) * 100);

    return table([
      ['Current Spawn Time', currentSpawnTime, percentUsed + '%'],
      ['Max Spawn Time', maxSpawnTime, '100%'],
      ['Remaining', maxSpawnTime - currentSpawnTime, 100 - percentUsed + '%'],
    ]);
  }

  public static labs(colonyRoom: string): string {
    const colony = global.kernel.data.empire.getColony(colonyRoom);
    if (!colony) return 'Colony not found';

    const labStuff = colony.memory.lab;
    if (!labStuff || (!labStuff.reaction && !labStuff.boosts.length)) {
      return 'No lab data';
    }

    const tables: string[] = [];

    if (labStuff.reaction) {
      tables.push(
        table(
          [[labStuff.reaction.output, labStuff.reaction.amount]],
          ['Current Reaction', 'Remaining']
        )
      );
    }

    if (labStuff.boosts.length) {
      tables.push(
        table(
          labStuff.boosts.map(boost => [
            boost.compound,
            boost.amount,
            boost.lab || '-',
          ]),
          ['Compound', 'Amount', 'Lab']
        )
      );
    }

    return tables.join('<br>');
  }

  public static cacheStats(): string {
    const { cacheInTickCache, cacheForTicksCache, cacheInHeapCache } =
      getHeapCache();

    return table(
      [
        [
          '1 tick',
          Object.keys(cacheInTickCache).length,
          formatBytes(JSON.stringify(cacheInTickCache).length),
        ],
        [
          'n ticks',
          Object.keys(cacheForTicksCache).length,
          formatBytes(JSON.stringify(cacheForTicksCache).length),
        ],
        [
          'heap',
          Object.keys(cacheInHeapCache).length,
          formatBytes(JSON.stringify(cacheInHeapCache).length),
        ],
      ],
      ['Cache', 'Entries', 'Size']
    );
  }
}

function table(rows: any[][], heading?: any[]): string {
  const tableStyles = 'background: #111; font-size: 1.2rem;';
  const cellStyles = 'border: 1px solid #fff;';
  const divStyles = 'padding: 0.5rem 1rem;';
  return `<table style="${tableStyles}">${
    heading
      ? `<tr>${heading.map(
          cell =>
            `<th style="${cellStyles}"><div style="${divStyles}">${cell}</div></th>`
        )}</tr>`
      : ''
  }${rows.map(
    row =>
      `<tr>${row.map(
        cell =>
          `<td style="${cellStyles}"><div style="${divStyles}">${cell}</div></td>`
      )}</tr>`
  )}</table>`;
}
