// https://screeps.admon.dev/building-planner/?share=N4IgdghgtgpiBcIQBoQHcD2AnANgEwRCigxRAGcALCLAxKmvABjKwGMcEAOVAIwFcAlvkFgA5uQShyABwhowUkDIyT4AbVAAPBACYArKgCeegIwBfZNr0AWYwlNdL1+Lp4gTriwF1LFAC7YEGJw8KAqapogOq6GHnq65r6oOKIA1koRCFExugDM9q55SX6BaDBYmarZLrp28UXO0baFuhZWza66rYkduQBsPU259Z66TMMtDXUlqP4VUKIQnGHK1Rq1BdOJySBYGBB04es5U56mAJyTRa0TfQmt7bWmQ-ddrcVv+a0213Wt+j+cTGvy+g2mn1qAHZXrVwWMnp0DLc-lsxv0-kxHtdLiivsCHE4wYVTFC-u4xpCkRcfn9Rg4MfiSYzavTXETNq0OUiCey-vC9NzcmiGX9ug1TCzOo5YdKKWYcfLGm8ZdNQS48ljpncNVqEddNbKYoaIWLWmSvjTpoCvkrdFLcjDphaXLjrZjWg6zOa-i8JS6kXrCTirecrpaSeHakrHH8necybsYFp5mByIIMIpVlkNkiRbEzWrfR8PdsQ9iVaGEqXKcWi19xWMbbVG3ovV4ATXbOXTbajXp43oqQNaUz3V82fbUT7K6PakGC18-ejCwm6SSA8KN+vnUCZ3D90iBa528jpqfjwY452voOT+Sb9G50i7zMI73alWun8v20f3jal5S5+UjEDtWvcDbwrJ9IJgsMIPgqCJSFNsSRQ2Jt12HAIF4KpIhbACkWXPQdSRVt4GApdoMDQjcgXSjnlAqjkNXYMvnzYDdjAfg0gqPCah5EtdgwXhyAqAA3PjsxOTkWN8cxzCAA

import { BuildingPlans } from 'classes/RoomPlanner';

type BunkerPlan = { dx: number; dy: number };

const storage: BunkerPlan[] = [{ dx: 1, dy: 0 }];
const terminal: BunkerPlan[] = [{ dx: -1, dy: 0 }];
const link: BunkerPlan[] = [{ dx: -1, dy: 1 }];
const nuker: BunkerPlan[] = [{ dx: 1, dy: 1 }];
const observer: BunkerPlan[] = [{ dx: -1, dy: -4 }];

const tower: BunkerPlan[] = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -2 },
  { dx: 0, dy: 2 },
  { dx: -2, dy: 0 },
  { dx: 2, dy: 0 },
];

const road_windmill: BunkerPlan[] = [
  { dx: 0, dy: -3 },
  { dx: 1, dy: -2 },
  { dx: 2, dy: -1 },
  { dx: 3, dy: 0 },
  { dx: 4, dy: 1 },
  { dx: 5, dy: 2 },
  { dx: 2, dy: 1 },
  { dx: 1, dy: 2 },
  { dx: 0, dy: 3 },
  { dx: -1, dy: 4 },
  { dx: -2, dy: 5 },
  { dx: -1, dy: 2 },
  { dx: -2, dy: 1 },
  { dx: -3, dy: 0 },
  { dx: -4, dy: -1 },
  { dx: -5, dy: -2 },
  { dx: -2, dy: -1 },
  { dx: -2, dy: -1 },
  { dx: -1, dy: -2 },
  { dx: 1, dy: -4 },
  { dx: 2, dy: -5 },
];

const road_perimeter: BunkerPlan[] = [
  { dx: 3, dy: -5 },
  { dx: 4, dy: -4 },
  { dx: 5, dy: -3 },
  { dx: 6, dy: -2 },
  { dx: 6, dy: -1 },
  { dx: 6, dy: 0 },
  { dx: 6, dy: 1 },
  { dx: 5, dy: 3 },
  { dx: 4, dy: 4 },
  { dx: 3, dy: 5 },
  { dx: 2, dy: 6 },
  { dx: 1, dy: 6 },
  { dx: 0, dy: 6 },
  { dx: -1, dy: 6 },
  { dx: -3, dy: 5 },
  { dx: -4, dy: 4 },
  { dx: -5, dy: 3 },
  { dx: -6, dy: 2 },
  { dx: -6, dy: 1 },
  { dx: -6, dy: 0 },
  { dx: -6, dy: -1 },
  { dx: -5, dy: -3 },
  { dx: -4, dy: -4 },
  { dx: -3, dy: -5 },
  { dx: -2, dy: -6 },
  { dx: -1, dy: -6 },
  { dx: 0, dy: -6 },
  { dx: 1, dy: -6 },
];

const lab: BunkerPlan[] = [
  // RCL 6
  { dx: -2, dy: -3 }, // Input
  { dx: -3, dy: -2 }, // Input
  { dx: -2, dy: -2 },

  // RCL 7
  { dx: -3, dy: -1 },
  { dx: -4, dy: -2 },
  { dx: -4, dy: -3 },

  // RCL 8
  { dx: -3, dy: -3 },
  { dx: -3, dy: -4 },
  { dx: -2, dy: -4 },
  { dx: -1, dy: -3 },
];

const extension: BunkerPlan[] = [
  // Top right
  { dx: 1, dy: -3 },
  { dx: 2, dy: -3 },
  { dx: 2, dy: -2 },
  { dx: 3, dy: -2 },
  { dx: 3, dy: -1 },
  { dx: 4, dy: 0 },
  { dx: 5, dy: 0 },
  { dx: 5, dy: 1 },
  { dx: 5, dy: -1 },
  { dx: 5, dy: -2 },
  { dx: 4, dy: -2 },
  { dx: 4, dy: -3 },
  { dx: 3, dy: -3 },
  { dx: 3, dy: -4 },
  { dx: 2, dy: -4 },

  // Bottom right
  { dx: 3, dy: 1 },
  { dx: 3, dy: 2 },
  { dx: 2, dy: 2 },
  { dx: 2, dy: 3 },
  { dx: 1, dy: 3 },
  { dx: 1, dy: 4 },
  { dx: 0, dy: 4 },
  { dx: 0, dy: 5 },
  { dx: -1, dy: 5 },
  { dx: 1, dy: 5 },
  { dx: 2, dy: 5 },
  { dx: 2, dy: 4 },
  { dx: 3, dy: 4 },
  { dx: 3, dy: 3 },
  { dx: 4, dy: 3 },
  { dx: 4, dy: 2 },

  // Bottom left
  { dx: -1, dy: 3 },
  { dx: -2, dy: 3 },
  { dx: -2, dy: 2 },
  { dx: -3, dy: 2 },
  { dx: -3, dy: 1 },
  { dx: -4, dy: 1 },
  { dx: -4, dy: 0 },
  { dx: -5, dy: 0 },
  { dx: -5, dy: -1 },
  { dx: -5, dy: 1 },
  { dx: -5, dy: 2 },
  { dx: -4, dy: 2 },
  { dx: -4, dy: 3 },
  { dx: -3, dy: 3 },
  { dx: -3, dy: 4 },
  { dx: -2, dy: 4 },

  // Top by labs
  { dx: 1, dy: -5 },
  { dx: 0, dy: -5 },
  { dx: -1, dy: -5 },
  { dx: -1, dy: -4 },
  { dx: -2, dy: -5 },
];

const spawn: BunkerPlan[] = [
  { dx: 1, dy: -1 },
  { dx: 4, dy: -1 },
  { dx: 0, dy: -4 },
];

// Ramparts just cover entire bunker
const rampart: BunkerPlan[] = road_perimeter.concat(
  spawn,
  tower,
  storage,
  extension,
  terminal,
  link,
  nuker,
  observer,
  lab,
  road_windmill.filter(plan => Math.abs(plan.dx) < 6 && Math.abs(plan.dy) < 6)
);

// Based off bunker center, NOT first spawn
const bunkerPlans: { [key in BuildableStructureConstant]?: BunkerPlan[] } = {
  [STRUCTURE_SPAWN]: spawn,
  [STRUCTURE_EXTENSION]: extension,
  [STRUCTURE_TOWER]: tower,
  [STRUCTURE_STORAGE]: storage,
  [STRUCTURE_LINK]: link,
  [STRUCTURE_TERMINAL]: terminal,
  [STRUCTURE_NUKER]: nuker,
  [STRUCTURE_OBSERVER]: observer,
  [STRUCTURE_ROAD]: road_windmill.concat(road_perimeter),
  [STRUCTURE_LAB]: lab,
  [STRUCTURE_RAMPART]: rampart,
};

function calculateRoomPosition(
  baseCenter: RoomPosition,
  plan: BunkerPlan
): RoomPosition {
  return new RoomPosition(
    baseCenter.x + plan.dx,
    baseCenter.y + plan.dy,
    baseCenter.roomName
  );
}

export function generateBunkerPlans(baseCenter: RoomPosition): BuildingPlans {
  const plans: BuildingPlans = {};

  for (const structureType in bunkerPlans) {
    plans[structureType as BuildableStructureConstant] = (
      bunkerPlans[structureType as BuildableStructureConstant] as BunkerPlan[]
    ).map(plan => calculateRoomPosition(baseCenter, plan));
  }

  return plans;
}
