import { Colony } from 'classes/Colony';
import { cacheInTick } from 'utils/cache';
import { pursueAttack } from 'utils/combat';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { ProcessType } from '..';
import { MoveProcessData } from '../actions/move';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeGuardProcessData extends LifetimeProcessData {
  /** Packed construction site ID */
  guardSite?: string;

  /** Packed pos of current `guardSite` */
  guardPos?: string;
}

export class LifetimeGuardProcess extends LifetimeProcess<LifetimeGuardProcessData> {
  type: ProcessType = 'GUARD';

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

    if (!this.data.guardSite || !this.data.guardPos) {
      const site = LifetimeGuardProcess.findGuardSite(this.colony!);

      if (site) {
        this.data.guardSite = packId(site.id);
        this.data.guardPos = packPos(site.pos);
      } else {
        creep.sayBored();
        return;
      }
    }

    const sitePos = unpackPos(this.data.guardPos);
    const range = sitePos.isWalkable([creep.name]) ? 0 : 1;

    // First, move to target room if not already there
    if (creep.pos.roomName !== sitePos.roomName) {
      this.fork<MoveProcessData>(
        'MOVE',
        this.name + '-MOVE',
        this.priority - 2,
        {
          creep: creep.name,
          pos: packPos(sitePos),
          opts: { range },
        }
      );
      return;
    }

    // In target room so we have vision, if site doesn't exist, find new target site
    const site = Game.getObjectById(
      unpackId<ConstructionSite>(this.data.guardSite)
    );

    if (!site) {
      delete this.data.guardSite;
      delete this.data.guardPos;
      return;
    }

    const stompers = creep.room.findHostiles(false);
    const stompersNearSite = stompers.filter(stomper =>
      stomper.pos.inRangeTo(sitePos, 4)
    );

    if (stompersNearSite.length) {
      Game.notify('Guard defending construction site in ' + sitePos.roomName);
      creep.say('👿', true);

      // Attack closest stomper
      const stomper = creep.pos.findClosestByRange(stompersNearSite)!;

      // If site is walkable and creep is already on it, stay put and attack from there
      if (creep.pos.isEqualTo(sitePos)) {
        if (creep.pos.isNearTo(stomper)) {
          creep.attack(stomper);
        }
      } else {
        pursueAttack(creep, stomper);
      }
    } else {
      // If no stompers near site, move to site, or do nothing if already there
      if (!creep.pos.inRangeTo(sitePos, range)) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(sitePos),
            opts: {
              range,
            },
          }
        );
      }

      if (stompers.length) {
        creep.say('👀', true);
      }
    }
  }

  public static findGuardSite(colony: Colony): ConstructionSite | undefined {
    return cacheInTick(colony.roomName + '_findGuardSite', () => {
      const constructionSites = colony.constructionSites.filter(
        site =>
          site.progress > 0 &&
          (site.pos.roomName !== colony.roomName || !colony.towers.length)
      );

      if (!constructionSites.length) return;

      return _.max(constructionSites, 'progress');
    });
  }
}

declare var global: any;
global.findGuardSite = LifetimeGuardProcess.findGuardSite;
