export type FlagTypes =
  | 'VISUALIZE_PROCS'
  | 'VISUALIZE_COLONY'
  | 'VISUALIZE_CONSTRUCTION'
  | 'VISUALIZE_LABS'
  | 'VISUALIZE_OUTPOSTS'
  | 'VISUALIZE_EXPANSION';

const flags: Record<FlagTypes, [ColorConstant, ColorConstant]> = {
  // White - room visuals
  VISUALIZE_PROCS: [COLOR_WHITE, COLOR_RED],
  VISUALIZE_COLONY: [COLOR_WHITE, COLOR_WHITE],
  VISUALIZE_CONSTRUCTION: [COLOR_WHITE, COLOR_ORANGE],
  VISUALIZE_LABS: [COLOR_WHITE, COLOR_CYAN],
  VISUALIZE_OUTPOSTS: [COLOR_WHITE, COLOR_YELLOW],
  VISUALIZE_EXPANSION: [COLOR_WHITE, COLOR_PURPLE],
};

type FlagColorTable = Partial<
  Record<ColorConstant, Partial<Record<ColorConstant, FlagTypes>>>
>;

// Build table based on `flags`
const _flagColorTable: FlagColorTable = Object.keys(flags).reduce(
  (table, type) => {
    const [primaryColor, secondaryColor] = flags[type as FlagTypes];

    if (!table[primaryColor]) {
      table[primaryColor] = {};
    }

    table[primaryColor]![secondaryColor] = type as FlagTypes;

    return table;
  },
  {} as FlagColorTable
);

function getFlagType(flag: Flag): FlagTypes | undefined {
  return _flagColorTable[flag.color]?.[flag.secondaryColor];
}

let _flagCacheTick = 0;
let _flagCache: Partial<Record<FlagTypes | '_', Flag[]>> = {};

export class FlagCache {
  private static populateCache(): void {
    if (_flagCacheTick === Game.time) return;
    _flagCacheTick = Game.time;
    _flagCache = {};

    for (const name in Game.flags) {
      const type = getFlagType(Game.flags[name]) || '_';

      if (!_flagCache[type]) _flagCache[type] = [];
      _flagCache[type]!.push(Game.flags[name]);
    }
  }

  public static getByType(type: FlagTypes, roomName?: string): Flag[] {
    this.populateCache();
    const byType = _flagCache[type];

    if (!byType) return [];
    if (!roomName) return byType;
    return byType.filter(flag => flag.pos.roomName === roomName);
  }
}
