import { CreepBuilder } from 'classes/CreepBuilder';
import { TravelTracker } from 'classes/TravelTracker';
import { config } from 'config';
import { ProcessType } from '..';
import { LifetimeReserverProcessData } from '../lifetime/reserver';
import { ColonySubProcess, ColonySubProcessData } from './colony';

export interface ReservationManagementProcessData extends ColonySubProcessData {
  /** Names of reserver creeps */
  reservers: string[];

  /** Outpost room name */
  roomName: string;
}

/** Handles base planning, construction, and repairs */
export class ReservationManagementProcess extends ColonySubProcess<ReservationManagementProcessData> {
  type: ProcessType = 'RESERVATION_MGMT';

  private MIN_RESERVE_THRESHOLD = 2500;

  run() {
    // Stop process if colony ended
    const colonyProcess = this.getColonyProcess();

    if (
      !colonyProcess ||
      colonyProcess!.complete ||
      !this.colony ||
      !this.colony.outpostNames.includes(this.data.roomName)
    ) {
      this.complete = true;
      return;
    }

    // Remove dead creeps
    this.data.reservers = this.data.reservers.filter(name => Game.creeps[name]);

    // Spawn reserver if needed
    if (
      !Memory.rooms[this.data.roomName]?.defcon?.level &&
      !Memory.rooms[this.colony.roomName]?.defcon?.level &&
      this.shouldSpawnReserver()
    ) {
      const creepName = this.spawnCreep(
        this.name + 'reserver',
        'R',
        'reserver',
        config.priority.RESERVER,
        this.name,
        { limit: Game.rooms[this.data.roomName] ? undefined : [CLAIM, 1] } // Only 1 CLAIM if we lost vision
      );

      if (creepName) {
        this.data.reservers.push(creepName);
        this.kernel.spawnProcess<LifetimeReserverProcessData>(
          'RESERVER',
          'lifetime-' + creepName,
          config.priority.RESERVER,
          {
            creep: creepName,
            colonyProcess: this.data.colonyProcess,
            roomName: this.data.roomName,
          },
          this.name
        );
      }
    } else {
      this.colony.removeFromSpawnQueue(this.name + 'reserver');
    }
  }

  private shouldSpawnReserver(): boolean {
    // Make sure we can even spawn a creep with CLAIM parts (at low RCL)
    if (
      CreepBuilder.build('reserver', this.colony!.room.energyCapacityAvailable)
        .body.length === 0
    ) {
      return false;
    }

    // Max of 1 reserver for now, plus 1 in transit
    if (this.data.reservers.length > 1) return false;

    const controller = Game.rooms[this.data.roomName]?.controller;

    // If we don't have visibility, go ahead and spawn a reserver
    // It may not be needed, or it may be the only way to get vision again
    if (!controller) {
      if (this.data.reservers.length) return false;
      return true;
    }

    let ticksToEnd = controller.reservation?.ticksToEnd || 0;

    // Handle timing for low rcl
    if (ticksToEnd === 1 && this.data.reservers.length === 1) {
      const travelTime =
        TravelTracker.getTravelTime(this.data.reservers[0]) || 50;
      const creep = Game.creeps[this.data.reservers[0]];
      if (creep.spawning) return false;

      if (
        travelTime &&
        creep.ticksToLive! <= travelTime + creep.getSpawnTime() + 50
      ) {
        return true;
      }
      return false;
    }

    if (this.data.reservers.length) {
      return false;
    }

    return (
      (controller.reservation?.ticksToEnd || 0) < this.MIN_RESERVE_THRESHOLD
    );
  }
}
