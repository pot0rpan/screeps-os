import { TravelTracker } from 'classes/TravelTracker';
import { config } from 'config';
import { packId, packPos, unpackId, unpackPos } from 'utils/packrat';
import { isDamaged } from 'utils/structure';
import { ProcessType } from '..';
import { DropProcessData } from '../actions/drop';
import { HarvestProcessData } from '../actions/harvest';
import { MoveProcessData } from '../actions/move';
import { RepairProcessData } from '../actions/repair';
import { TransferProcessData } from '../actions/transfer';
import { LifetimeProcess, LifetimeProcessData } from './Lifetime';

export interface LifetimeHarvesterProcessData extends LifetimeProcessData {
  /** Packed source ID */
  source: string;

  /** Packed source pos */
  sourcePos: string;

  /** Packed container ID if available, false if not */
  container?: string | false;

  /** Packed link ID if available, false if not */
  link?: string | false;
}

export class LifetimeHarvesterProcess extends LifetimeProcess<LifetimeHarvesterProcessData> {
  type: ProcessType = 'HARVESTER';

  run() {
    const creep = this.creep();

    if (!creep) {
      this.complete = true;
      this.handleCreepDeath();
      return;
    }

    if (creep.spawning) {
      return;
    }

    const sourcePos = unpackPos(this.data.sourcePos);

    // Initialize container data on first tick we have vision in the target room
    if (
      this.data.container === undefined &&
      creep.room.name === sourcePos.roomName
    ) {
      const container = this.colony?.sourceContainer(
        unpackId<Source>(this.data.source)
      );

      if (container instanceof StructureContainer) {
        this.data.container = packId(container.id);
      } else {
        this.data.container = false;
      }
    }

    // Initialize link data on first tick we have vision in the target room
    if (
      this.data.link === undefined &&
      creep.room.name === sourcePos.roomName
    ) {
      const link = this.colony?.sourceLink(unpackId<Source>(this.data.source));
      this.data.link = link ? packId(link.id) : false;
    }

    // Move to source and stay there
    if (!creep.pos.isNearTo(sourcePos)) {
      // Fix bug where if a harvester spawns even 1 tick too early,
      // and can't get to the source due to the previous harvester blocking,
      // then travel ticks gets increased, and continues increasing forever each new creep
      if (creep.pos.inRangeTo(sourcePos, 3)) {
        TravelTracker.creepReachedDestination(creep);
      }

      // Go to container pos if it's open, otherwise just in range 1 of source
      const containerPos = this.data.container
        ? Game.getObjectById(unpackId<StructureContainer>(this.data.container))
            ?.pos
        : undefined;

      if (
        containerPos &&
        !containerPos.lookFor(LOOK_CREEPS).find(
          // Ignore creeps that will be dead by the time we get there
          crp =>
            crp.name !== creep.name &&
            crp.ticksToLive! > crp.memory._travelTicks! + crp.getSpawnTime()
        )
      ) {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(containerPos),
            opts: { range: 0, allowHostile: false },
          }
        );
      } else {
        this.fork<MoveProcessData>(
          'MOVE',
          this.name + '-MOVE',
          this.priority - 2,
          {
            creep: creep.name,
            pos: packPos(sourcePos),
            opts: {
              range:
                // Stop 1 step short of source if we didn't have vision to see container/link pos yet
                // That will allow us to path 1 step to get to the best position next tick
                this.data.container === undefined &&
                this.data.link === undefined
                  ? 2
                  : 1,
              allowHostile: false,
            },
          }
        );
      }
      return;
    }

    if (
      !creep.getActiveBodyparts(CARRY) ||
      creep.store.getFreeCapacity(RESOURCE_ENERGY) >=
        creep.getActiveBodyparts(WORK) * HARVEST_POWER
    ) {
      TravelTracker.creepReachedDestination(creep);
      this.fork<HarvestProcessData>(
        'HARVEST',
        this.name + '-HARVEST',
        this.priority - 2,
        {
          creep: this.data.creep,
          source: this.data.source,
          drop: !creep.getActiveBodyparts(CARRY),
        }
      );
    } else {
      if (this.data.link) {
        const link = Game.getObjectById(
          unpackId<StructureLink>(this.data.link)
        );

        // Link was destroyed, check for a new one next tick
        if (!link) {
          delete this.data.link;
          return;
        }

        if (
          link.store.getUsedCapacity(RESOURCE_ENERGY) >
          config.MAX_LINK_ENERGY + creep.store.getCapacity(RESOURCE_ENERGY)
        ) {
          if (this.colony?.centerLink) {
            this.colony!.queueLinkTransfer(
              this.data.link,
              packId(this.colony.centerLink.id)
            );
          }
        } else {
          this.fork<TransferProcessData>(
            'TRANSFER',
            this.name + '-TRANSFER',
            this.priority - 2,
            {
              creep: this.data.creep,
              target: this.data.link,
              type: RESOURCE_ENERGY,
            }
          );
        }
      } else if (
        this.data.container &&
        Game.getObjectById(
          unpackId<StructureContainer>(this.data.container)
        )?.pos.isNearTo(creep)
      ) {
        // If we're full and container hits are low, repair it
        // No sense making a mason walk all the way here when we have WORK parts
        if (
          isDamaged(
            Game.getObjectById(
              unpackId<StructureContainer>(this.data.container)
            )!
          )
        ) {
          this.fork<RepairProcessData>(
            'REPAIR',
            this.name + '-REPAIR',
            this.priority - 2,
            { creep: creep.name, target: this.data.container }
          );
        } else {
          this.fork<TransferProcessData>(
            'TRANSFER',
            this.name + '-TRANSFER',
            this.priority - 2,
            {
              creep: this.data.creep,
              target: this.data.container,
              type: RESOURCE_ENERGY,
            }
          );
        }
      } else {
        this.fork<DropProcessData>(
          'DROP',
          this.name + '-DROP',
          this.priority - 2,
          { creep: this.data.creep, type: RESOURCE_ENERGY }
        );
      }
    }
  }
}
