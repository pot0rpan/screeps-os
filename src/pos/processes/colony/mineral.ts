import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import { packPos, unpackId } from 'utils/packrat';
import { config } from 'config';
import { LifetimeTransporterProcessData } from '../lifetime/transporter';
import { workRate } from 'utils/calculations/bodyParts';
import { LifetimeMineralHarvesterProcessData } from '../lifetime/harvesterMineral';
import { normalizePos } from 'utils/roomPosition';

export interface MineralProcessData extends ColonySubProcessData {
  /** Packed extractor ID */
  extractor: string;

  /** Packed mineral ID */
  mineral: string;

  /** Packed mineral pos */
  mineralPos: string;

  /** Harvester creep names */
  harvesters: string[];

  /** Transporter creep names */
  transporters: string[];
}

export class MineralProcess extends ColonySubProcess<MineralProcessData> {
  type: ProcessType = 'MINERAL';

  run() {
    // if (1 === 1) return;

    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.data.extractor ||
      !this.data.mineral ||
      !this.data.mineralPos
    ) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.harvesters = this.data.harvesters.filter(
      name => Game.creeps[name]
    );
    this.data.transporters = this.data.transporters.filter(
      name => Game.creeps[name]
    );

    const mineral = Game.getObjectById(unpackId<Mineral>(this.data.mineral));
    const extractor = Game.getObjectById(
      unpackId<StructureExtractor>(this.data.extractor)
    );

    if (!mineral || !extractor) {
      this.complete = true;
      return;
    }

    let containerPos = this.colony.sourceContainer(mineral.id);
    if (!containerPos) {
      this.complete = true;
      return;
    }
    containerPos = normalizePos(containerPos);

    // Suspend if empty since minerals take thousands of ticks to regenerate
    if (mineral.mineralAmount === 0) {
      this.suspend = mineral.ticksToRegeneration;
      return;
    }

    // Suspend if terminal is full
    const terminal = this.colony.terminal;
    if (
      terminal instanceof StructureTerminal &&
      (terminal.store.getUsedCapacity(mineral.mineralType) > 50000 ||
        terminal.store.getFreeCapacity() < 10000)
    ) {
      this.suspend = 1000;
      return;
    }

    // Spawn 1 harvester if not defcon
    if (
      this.data.harvesters.length < 1 &&
      !Memory.rooms[this.colony.roomName]?.defcon?.level
    ) {
      const t1Boost = this.getAvailableBoosts(
        'mineral_harvester',
        'harvest'
      ).find(boost => boost.tier === 1);

      const creepName = this.spawnCreep(
        this.name + 'harvester',
        'M',
        'mineral_harvester',
        config.priority.MINERAL_HARVESTER,
        this.name,
        t1Boost
          ? {
              tier: t1Boost.tier,
              boostCompounds: [
                [t1Boost.compound, t1Boost.parts * LAB_BOOST_MINERAL],
              ],
            }
          : undefined
      );

      if (creepName) {
        this.data.harvesters.push(creepName);
        this.kernel.spawnProcess<LifetimeMineralHarvesterProcessData>(
          'MINERAL_HARVESTER',
          'lifetime-' + creepName,
          config.priority.MINERAL_HARVESTER,
          {
            colonyProcess: this.data.colonyProcess,
            creep: creepName,
            mineral: this.data.mineral,
            containerPos: packPos(containerPos),
          },
          this.name
        );
      }
    }

    // Spawn correctly sized transporters since we should need < 1 at RCL 6+
    const carryPartsNeeded = this.carryPartsNeeded(
      this.harvestRate(),
      this.data.transporters,
      this.colony.storage,
      mineral
    );

    if (carryPartsNeeded) {
      const creepName = this.spawnCreep(
        this.name + 'transporter',
        'T',
        'transporter',
        config.priority.TRANSPORTER - this.data.transporters.length * 2,
        this.name,
        { limit: [CARRY, carryPartsNeeded] }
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
            sourceId: this.data.mineral,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name + 'transporter');
    }
  }

  /**
   * Calculates the resource/tick we're actually extracting from the mineral,
   * accounting for the extractor cooldown
   * */
  private harvestRate(): number {
    // Wait for harvesters to get boosted before calculating
    if (
      this.data.harvesters.find(
        name => Game.creeps[name]?.getProcess()?.needToBoost
      )
    ) {
      return 0;
    }

    return (
      workRate(this.data.harvesters, WORK, 'harvest', HARVEST_MINERAL_POWER) /
      EXTRACTOR_COOLDOWN
    );
  }
}
