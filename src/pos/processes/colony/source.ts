import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { LifetimeHarvesterProcessData } from '../lifetime/harvester';
import { unpackId, unpackPos } from 'utils/packrat';
import { config } from 'config';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { workRate } from 'utils/calculations/bodyParts';
import { shouldStillAbandon } from 'utils/calculations/expansion';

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
    // Don't spawn if the room is under attack
    if (
      !Memory.rooms[roomName]?.defcon?.level &&
      (!source || this.harvestRate() < this.maxHarvestRate(source)) &&
      this.data.harvesters.length <
        (source?.pos.getAdjacentPositions(1).length ?? 1) &&
      (roomName !== this.colony.roomName ||
        this.data.harvesters.length === 0 ||
        !this.colony.sourceLink(source!.id))
    ) {
      const creepName = this.spawnCreep(
        this.name + 'harvester',
        'harvester-' + this.data.source,
        'harvester',
        config.priority.HARVESTER +
          spawnPriorityBoost -
          this.data.harvesters.length * 2,
        this.name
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
      !this.colony.sourceLink(source.id) &&
      this.carryPartsNeeded(
        Math.min(this.harvestRate(), this.maxHarvestRate(source)),
        this.data.transporters,
        this.colony!.roomPlanner.bunkerCenter ||
          new RoomPosition(25, 25, this.colony!.roomName),
        source
      );

    // Spawn more transporters if needed
    if (shouldSpawnTransporter) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'transporter-' + this.data.source,
        'transporter',
        config.priority.TRANSPORTER +
          spawnPriorityBoost -
          this.data.transporters.length * 2,
        this.name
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

  /** Calculates the energy/tick that our creeps are actually extracting from this source */
  private harvestRate(): number {
    return workRate(this.data.harvesters, WORK, HARVEST_POWER);
  }

  /** Calculates max energy/tick we could potentially extract from this source */
  private maxHarvestRate(source: Source): number {
    return source.energyCapacity / ENERGY_REGEN_TIME;
  }

  private harvestPartsNeeded(source: Source): number {
    return (
      Math.ceil(
        (this.maxHarvestRate(source) - this.harvestRate()) / HARVEST_POWER
      ) + 1
    );
  }
}
