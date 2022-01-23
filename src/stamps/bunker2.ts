// https://screeps.admon.dev/building-planner/?share=N4IgdghgtgpiBcIQBoQHcD2AnANgEwRCigxRAGcALCLAxKmvABjKwGMcEAOVAIwFcAlvkFgA5uQSgcEXlJAAHDJPgBtUAA8EAJiaoAnggCM2gL7JNOvSEPwjAZnOX42oweNmLILS7c3jjl4+2trudoHO2vZhJk7eOtH+dkZxwaFJRilBOum2RkypCTEFALrmIFgYEHSgSirq8S65HoW+MVmR1nkdja7FrVExEb3NdgAsA355E9kuXcYzkWMxnkvtA8sZBbODSQCcrUZ7Q4fHGasjYQc7U9wD8-AA7KdhAGyHPEnPs0aPYVyHP5bD7rH6faaAmKLRpGV5Qw4AVhOP02eQuPiMqOMPQxWLs22cRiR+0OcJJKLC30JePeOxpG0pLySCPuYWhwVu8HZOTZIKS3LsQNsAthvIpSQBdP+iLCLJ2iVsLLKqAALjAsFBRBBOPBasoEA1gg98qZlRQVdgIGI4LrFPq1ITwXczeQFBA0GB5HUDYSzrZJZ0rnzbAczUo0OqAMpuj1e+2GqzSs04UQAazj9V9-TNbAwYHIKqw-DYarwAHVtTq9ZmYX6EKHyhaI1gMz7a4yfkL68GWjtRgH2xkcYmku8zTANGr84I862HTDif7SdKfouEFSF29l19IaOe-BaY7ZbvFdvTz8ybZD71OXLA8zJlu+8fn3v5U-Igr1wNRhvgl-4AHDEnXCE8AjPcDVxWGUhxgvICRhS9jAQjEkOSCC7HRYwu0wsCnjwzIGXJLMMhFPFrkiTk-wWF9CTXLkBgAgVtDxO8YTxBw4IWRj4SlDJHDNDBeHIdUADd1TnBM7DrBizQAMwgEtsFsas2w5IMzTAfhUwk21vXnYDs1MYygA

import { BunkerPlan } from './bunker';

export type StampPlans = { [key in BuildableStructureConstant]?: BunkerPlan[] };

const storage: BunkerPlan[] = [{ dx: -1, dy: -1 }];
const terminal: BunkerPlan[] = [{ dx: 1, dy: 1 }];
const link: BunkerPlan[] = [{ dx: 0, dy: 1 }];
const nuker: BunkerPlan[] = [{ dx: -1, dy: 1 }];
const observer: BunkerPlan[] = [{ dx: 0, dy: -5 }];
const factory: BunkerPlan[] = [{ dx: 2, dy: 0 }];
const powerSpawn: BunkerPlan[] = [{ dx: 1, dy: -1 }];

const tower: BunkerPlan[] = [
  { dx: 0, dy: -2 },
  { dx: -2, dy: 0 },
  { dx: -1, dy: 3 },
  { dx: 3, dy: -1 },
  { dx: 0, dy: 2 },
  { dx: 1, dy: -3 },
];

const spawn: BunkerPlan[] = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
];

const lab: BunkerPlan[] = [
  { dx: 2, dy: 3 }, // Input
  { dx: 3, dy: 2 }, // Input
  { dx: 1, dy: 3 },
  { dx: 3, dy: 1 },
  { dx: 2, dy: 4 },
  { dx: 4, dy: 2 },
  { dx: 3, dy: 4 },
  { dx: 4, dy: 3 },
  { dx: 1, dy: 4 },
  { dx: 4, dy: 1 },
];

const road: BunkerPlan[] = [
  { dx: 0, dy: -3 },
  { dx: 1, dy: -2 },
  { dx: -1, dy: -2 },
  { dx: 2, dy: -1 },
  { dx: -2, dy: -1 },
  { dx: 3, dy: 0 },
  { dx: -3, dy: 0 },
  { dx: 2, dy: 1 },
  { dx: -2, dy: 1 },
  { dx: 1, dy: 2 },
  { dx: -1, dy: 2 },
  { dx: 0, dy: 3 },
  { dx: 0, dy: 4 },
  { dx: 0, dy: -4 },
  { dx: 4, dy: 0 },
  { dx: -4, dy: 0 },
  { dx: 2, dy: 2 },
  { dx: 3, dy: 3 },
  { dx: 4, dy: 4 },
  { dx: 3, dy: 5 },
  { dx: 2, dy: 5 },
  { dx: 1, dy: 5 },
  { dx: -1, dy: 5 },
  { dx: -2, dy: 5 },
  { dx: -3, dy: 5 },
  { dx: -4, dy: 4 },
  { dx: -5, dy: 3 },
  { dx: -5, dy: 2 },
  { dx: -5, dy: 1 },
  { dx: -5, dy: -1 },
  { dx: -5, dy: -2 },
  { dx: -5, dy: -3 },
  { dx: -4, dy: -4 },
  { dx: -3, dy: -5 },
  { dx: -2, dy: -5 },
  { dx: -1, dy: -5 },
  { dx: 1, dy: -5 },
  { dx: 2, dy: -5 },
  { dx: 3, dy: -5 },
  { dx: 4, dy: -4 },
  { dx: 5, dy: -3 },
  { dx: 5, dy: -2 },
  { dx: 5, dy: -1 },
  { dx: 5, dy: 1 },
  { dx: 5, dy: 2 },
  { dx: 5, dy: 3 },
];

// 33 Inside bunker
const extension: BunkerPlan[] = [
  // Top left
  { dx: -3, dy: -1 },
  { dx: -3, dy: -2 },
  { dx: -2, dy: -2 },
  { dx: -2, dy: -3 },
  { dx: -1, dy: -3 },
  { dx: -1, dy: -4 },
  { dx: -2, dy: -4 },
  { dx: -3, dy: -4 },
  { dx: -3, dy: -3 },
  { dx: -4, dy: -3 },
  { dx: -4, dy: -2 },
  { dx: -4, dy: -1 },

  // Bottom left
  { dx: -3, dy: 1 },
  { dx: -3, dy: 2 },
  { dx: -2, dy: 2 },
  { dx: -2, dy: 3 },
  // { dx: -1, dy: 3 },
  { dx: -1, dy: 4 },
  { dx: -2, dy: 4 },
  { dx: -3, dy: 4 },
  { dx: -3, dy: 3 },
  { dx: -4, dy: 3 },
  { dx: -4, dy: 2 },
  { dx: -4, dy: 1 },

  // Top right
  // { dx: 3, dy: -1 },
  { dx: 3, dy: -2 },
  { dx: 2, dy: -2 },
  { dx: 2, dy: -3 },
  // { dx: 1, dy: -3 },
  { dx: 1, dy: -4 },
  { dx: 2, dy: -4 },
  { dx: 3, dy: -4 },
  { dx: 3, dy: -3 },
  { dx: 4, dy: -3 },
  { dx: 4, dy: -2 },
  { dx: 4, dy: -1 },
];

// 27 around bunker perimeter, not protected by ramparts
// This brings total extension count up to 60 which is RCL 8 max
const extension_extra: BunkerPlan[] = [
  { dx: -5, dy: 0 },
  { dx: -6, dy: -1 },
  { dx: -6, dy: -3 },
  { dx: -5, dy: -4 },
  { dx: -4, dy: -5 },
  { dx: -3, dy: -6 },
  { dx: -1, dy: -6 },
  { dx: 1, dy: -6 },
  { dx: 3, dy: -6 },
  { dx: 4, dy: -5 },
  { dx: 5, dy: -4 },
  { dx: 6, dy: -3 },
  { dx: 6, dy: -1 },
  { dx: 5, dy: 0 },
  { dx: 6, dy: 1 },
  { dx: 6, dy: 3 },
  { dx: 5, dy: 4 },
  { dx: 4, dy: 5 },
  { dx: 3, dy: 6 },
  { dx: 1, dy: 6 },
  { dx: 0, dy: 5 },
  { dx: -1, dy: 6 },
  { dx: -3, dy: 6 },
  { dx: -4, dy: 5 },
  { dx: -5, dy: 4 },
  { dx: -6, dy: 3 },
  { dx: -6, dy: 1 },
];

// Ramparts just cover important structures, min cut walls are planned elsewhere
const rampart: BunkerPlan[] = [
  ...spawn,
  ...tower,
  ...storage,
  ...terminal,
  ...link,
  ...nuker,
  ...lab,
  ...factory,
  ...powerSpawn,
  ...extension,
  ...road,
];

// Based off base center, NOT first spawn
export const plans: StampPlans = {
  [STRUCTURE_SPAWN]: spawn,
  [STRUCTURE_EXTENSION]: extension.concat(extension_extra),
  [STRUCTURE_TOWER]: tower,
  [STRUCTURE_STORAGE]: storage,
  [STRUCTURE_LINK]: link,
  [STRUCTURE_TERMINAL]: terminal,
  [STRUCTURE_NUKER]: nuker,
  [STRUCTURE_OBSERVER]: observer,
  [STRUCTURE_ROAD]: road,
  [STRUCTURE_LAB]: lab,
  [STRUCTURE_RAMPART]: rampart,
  [STRUCTURE_FACTORY]: factory,
  [STRUCTURE_POWER_SPAWN]: powerSpawn,
};
