import { BuildingPlans } from 'classes/RoomPlanner';
import { BunkerPlan } from './bunker';
import { plans, StampPlans } from './bunker2';

/** Max distance from center to edges, used for placement with distrance transform */
export const BUNKER_SIZE = 6;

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

type RotationAmount = 0 | 1 | 2 | 3;

/** Rotate by 90 * n */
function rotatePlan(plan: BunkerPlan, rotation: RotationAmount): BunkerPlan {
  switch (rotation) {
    case 0:
      return { dx: plan.dx, dy: plan.dy }; // 1,-2
    case 1:
      return { dx: plan.dy * -1, dy: plan.dx }; // 2, 1
    case 2:
      return { dx: plan.dx * -1, dy: plan.dy * -1 }; // -1,2
    case 3:
      return { dx: plan.dy, dy: plan.dx * -1 }; // -2,-1
  }
}

type FlipAmount = 0 | 1;

/** Flip vertically only */
function flipPlan(plan: BunkerPlan, flip: FlipAmount): BunkerPlan {
  if (!flip) return { ...plan };
  return { dx: plan.dx * -1, dy: plan.dy };
}

export function generatePlans(
  baseCenter: RoomPosition,
  stamps: StampPlans
): BuildingPlans {
  const plans: BuildingPlans = {};

  for (const structureType in stamps) {
    plans[structureType as BuildableStructureConstant] = stamps[
      structureType as BuildableStructureConstant
    ]!.map(plan => calculateRoomPosition(baseCenter, plan));
  }

  // visualizePlans(baseCenter.roomName, plans);

  return plans;
}

function visualizePlans(roomName: string, plans: BuildingPlans): void {
  const visual = new RoomVisual(roomName);

  for (const structureType in plans) {
    for (const pos of plans[structureType as BuildableStructureConstant]!) {
      visual.structure(
        pos.x,
        pos.y,
        structureType as BuildableStructureConstant
      );
    }
  }
}

export function testBunkerPlans(center: RoomPosition): BuildingPlans {
  const buildingPlans = generatePlans(center, plans);
  const visual = new RoomVisual(center.roomName);

  for (const structureType in buildingPlans) {
    for (const pos of buildingPlans[
      structureType as BuildableStructureConstant
    ]!) {
      visual.structure(
        pos.x,
        pos.y,
        structureType as BuildableStructureConstant
      );
    }
  }

  return buildingPlans;
}
