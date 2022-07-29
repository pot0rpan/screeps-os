import { cacheInTick } from 'utils/cache';
import { pursueAttack } from 'utils/combat';
import { ProcessType } from '..';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeDefenderProcessData extends LifetimeProcessData {}

export class LifetimeDefenderProcess extends LifetimeProcess<LifetimeDefenderProcessData> {
  type: ProcessType = 'DEFENDER';

  run() {
    const creep = this.creep();

    if (!creep || !this.colony) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    const hostiles = this.colony.room.findDangerousHostiles();

    if (!hostiles) {
      creep.sayBored();
      return;
    }

    const obstacles = cacheInTick(
      creep.room.name + '_defender_hostileObstacles',
      () => {
        const obstacles: { pos: RoomPosition }[] = [];

        // Bail if no ramparts
        if (!this.colony?.ramparts.length) {
          return obstacles;
        }

        const positions: RoomPosition[] = [];

        // Get all positions near hostiles, with duplicates
        for (const hostile of hostiles) {
          positions.push(...hostile.pos.getAdjacentPositions(4));
        }

        // Check each pos only once, add to obstacles if no rampart
        const checked: { [key: string]: true } = {};

        for (const pos of positions) {
          if (checked[pos.toString()]) continue;
          checked[pos.toString()] = true;

          if (
            !pos
              .lookFor(LOOK_STRUCTURES)
              .find(struct => struct.structureType === STRUCTURE_RAMPART)
          ) {
            obstacles.push({ pos });
          }
        }

        return obstacles;
      }
    );

    const hostile = creep.pos.findClosestByRange(hostiles);

    if (!hostile) return;

    const closestRampart = hostile.pos.findClosestWalkableRampart(
      this.colony,
      [creep.name],
      true
    );

    if (closestRampart) {
      if (creep.pos.isNearTo(hostile)) {
        creep.attack(hostile);
      } else {
        creep.say('👀', true);
      }

      if (!creep.pos.isEqualTo(closestRampart.pos)) {
        creep.travelTo(closestRampart, { range: 0, obstacles });
      }

      return;
    }

    // No ramparts, just pursue and attack
    pursueAttack(creep, hostile);
  }
}
