import { pursueAttack } from 'utils/combat';
import { packId, packPos } from 'utils/packrat';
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

    const hostile = creep.pos.findClosestByRange(
      this.colony.room.findDangerousHostiles()
    );

    if (!hostile) return;

    const closestRampart = creep.pos.findClosestWalkableRampart(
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
        creep.travelTo(closestRampart, { range: 0 });
      }

      return;
    }

    // No ramparts, just pursue and attack
    pursueAttack(creep, hostile);
  }
}
