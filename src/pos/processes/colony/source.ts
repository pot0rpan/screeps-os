import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeHarvesterProcessData } from '../lifetime/harvester';
import { unpackId, unpackPos } from 'utils/packrat';
import { config } from 'config';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { workRate } from 'utils/calculations/bodyParts';
import { shouldStillAbandon } from 'utils/calculations/expansion';
import { TravelTracker } from 'classes/TravelTracker';
import { BodyTier } from 'classes/CreepBuilder';
import { cacheForTicks } from 'utils/cache';

export interface SourceProcessData extends ColonySubProcessData {
  /** Packed source ID */
  source: string;

  /** Packed source pos */
  sourcePos: string;

  /** Harvester creep names */
  harvesters: string[];

  /** Transporter creep names */
  transporters: string[];
}

export class SourceProcess extends ColonySubProcess<SourceProcessData> {
  type: ProcessType = 'SOURCE';

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();
    const roomName = unpackPos(this.data.sourcePos).roomName;

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      shouldStillAbandon(this.colony.roomName) ||
      (roomName !== this.colony.roomName &&
        !this.colony.outpostNames.includes(roomName)) ||
      !this.data.source ||
      !this.data.sourcePos
    ) {
      this.complete = true;
      return;
    }

    const source = Game.getObjectById(unpackId<Source>(this.data.source));

    // Remove dead creeps
    this.data.harvesters = this.data.harvesters.filter(
      name => Game.creeps[name]
    );
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    const spawnPriorityBoost =
      unpackPos(this.data.sourcePos).roomName === this.colony.roomName ? 0 : -2;

    // Spawn more harvesters if needed,
    // but make sure there are enough open spots around it
    // Unless no vision of a remote, then spawn 1 to gain vision
    // Don't spawn if the room or colony room is under attack
    if (this.shouldSpawnHarvester(roomName, source)) {
      let tier: BodyTier = 0;

      if (
        !source ||
        (!(
          this.colony.sourceContainer(source.id) instanceof StructureContainer
        ) &&
          !this.colony.sourceLink(source.id))
      ) {
        tier = -1;
      }

      const creepName = this.spawnCreep(
        this.name + 'harvester',
        'H',
        'harvester',
        config.priority.HARVESTER +
          spawnPriorityBoost -
          this.data.harvesters.length * 2,
        this.name,
        { tier }
      );

      if (creepName) {
        this.data.harvesters.push(creepName);
        this.kernel.spawnProcess<LifetimeHarvesterProcessData>(
          'HARVESTER',
          'lifetime-' + creepName,
          config.priority.HARVESTER,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
            source: this.data.source,
            sourcePos: this.data.sourcePos,
          },
          this.name
        );
      }
    }

    // If we don't have vision, we dont' have harvesters there harvesting yet, so wait
    if (!source) {
      return;
    }

    const shouldSpawnTransporter =
      !Memory.rooms[roomName]?.defcon?.level &&
      !Memory.rooms[this.colony.roomName]?.defcon?.level &&
      !this.colony.sourceLink(source.id);

    // If no roads yet, or we're still building them
    const shouldSpawnBalanced =
      this.colony.rcl < config.constructionRcls[STRUCTURE_ROAD] ||
      (this.colony.rcl === config.constructionRcls[STRUCTURE_ROAD] &&
        this.colony.constructionSites.length);

    let carryPartsNeeded = this.carryPartsNeeded(
      Math.min(this.harvestRate(), this.maxHarvestRate(source)),
      this.data.transporters,
      this.colony!.roomPlanner.bunkerCenter ||
        new RoomPosition(25, 25, this.colony!.roomName),
      source,
      { carryRatio: shouldSpawnBalanced ? 1 : 2 }
    );

    // Super early optimization, just get a tiny transporter out quick to get energy moving
    if (!this.data.transporters.length && this.colony.rcl <= 1) {
      carryPartsNeeded = 1;
    } else if (
      this.data.transporters.length &&
      this.colony.rcl >= 4 &&
      (carryPartsNeeded <= 2 ||
        (carryPartsNeeded <= 4 && source.pos.roomName !== this.colony.roomName))
    ) {
      // Don't spawn a tiny creep if we have other larger ones already to save CPU
      carryPartsNeeded = 0;
    }

    // Spawn more transporters if needed
    if (shouldSpawnTransporter && carryPartsNeeded) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'T',
        'transporter',
        config.priority.TRANSPORTER +
          spawnPriorityBoost -
          this.data.transporters.length * 2,
        this.name,
        {
          limit: [CARRY, carryPartsNeeded],
          tier: shouldSpawnBalanced ? -1 : 0,
        }
      );

      if (creepName) {
        this.data.transporters.push(creepName);
        this.kernel.spawnProcess<LifetimeTransporterProcessData>(
          'TRANSPORTER',
          'lifetime-' + creepName,
          config.priority.TRANSPORTER,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
            targetType: 'source',
            sourceId: this.data.source,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name + 'transporter');
    }
  }

  private shouldSpawnHarvester(
    roomName: string,
    source: Source | null
  ): boolean {
    if (roomName === this.colony!.roomName) {
      // Shouldn't ever happen but just in case
      if (!source) return false;

      // Under attack and no safemode active?
      if (
        Memory.rooms[roomName].defcon?.level &&
        !Game.rooms[roomName]?.controller?.safeMode
      ) {
        return false;
      }

      // Have enough already?
      if (this.harvestRate() >= this.maxHarvestRate(source)) {
        return false;
      }

      // Not enough room?
      if (
        this.data.harvesters.length >= source.pos.getAdjacentPositions(1).length
      ) {
        return false;
      }
    } else {
      // Have we spawned at least one to gain vision if we can't see source yet?
      if (!source && this.data.harvesters.length > 0) {
        return false;
      }

      // Is this outpost or the main colony room under attack?
      if (
        Memory.rooms[roomName]?.defcon?.level ||
        Memory.rooms[this.colony!.roomName]?.defcon?.level
      ) {
        return false;
      }

      // Have enough already?
      if (this.harvestRate() >= this.maxHarvestRate(source || undefined)) {
        return false;
      }

      // Not enough room?
      if (
        source &&
        this.data.harvesters.length >= source.pos.getAdjacentPositions(1).length
      ) {
        return false;
      }
    }

    return true;
  }

  /**
   * Calculates the energy/tick that our creeps are actually extracting from this source.
   * Filters out creeps that are dying
   *
   * TODO: Do this everywhere, this is mostly important for outpost harvesters,
   * so they have vision and can see container when they spawn, otherwise they drop on ground
   */
  private harvestRate(): number {
    return cacheForTicks(this.name + '_harvestRate', 20, () =>
      workRate(
        this.data.harvesters.filter(name => {
          const creep = Game.creeps[name];
          return (
            creep &&
            (creep.ticksToLive || Infinity) >
              creep.getSpawnTime() + TravelTracker.getTravelTime(creep.name)
          );
        }),
        WORK,
        'harvest',
        HARVEST_POWER
      )
    );
  }

  /** Calculates max energy/tick we could potentially extract from this source */
  private maxHarvestRate(source?: Source): number {
    return cacheForTicks(
      this.name + '_maxHarvestRate',
      20,
      () =>
        (source?.energyCapacity || SOURCE_ENERGY_NEUTRAL_CAPACITY) /
        ENERGY_REGEN_TIME
    );
  }
}
