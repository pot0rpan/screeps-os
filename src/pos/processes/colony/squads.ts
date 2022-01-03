import { ProcessType } from '..';
import { config } from 'config';
import { CreepType } from 'classes/CreepBuilder';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import {
  AnchorDirection,
  formSnake,
  formSquad,
  inSnakeFormation,
  inSquadFormation,
  snakeMove,
  squadFormationOffsets,
  squadMove,
} from 'utils/squads';
import { clamp, isNthTick } from 'utils';

declare global {
  interface CreepMemory {
    squad?: string;
  }
}

export type SquadType = 'blinky';
export type SquadNum = 2 | 4;

const squadTypes: Record<SquadType, CreepType> = {
  blinky: 'blinker',
};

export interface SquadOpts {
  /** Squad type */
  type: SquadType;

  /** Number of creeps to spawn */
  size: SquadNum;

  /** Room name to attack */
  targetRoom: string;
}

export interface SquadMemory extends SquadOpts {
  /** Names of creeps currently alive in squad */
  creeps: string[];

  /** Squad's state */
  state?: 'SPAWNING' | 'RENEWING' | 'BOOSTING' | 'READY';

  /** Attack state of entire squad once we're in the target room */
  attackState?:
    | 'TRAVEL_GROUP' // Traveling to grouping room
    // | 'GROUP' // In grouping room, time to get in squad formation
    // | 'TRAVEL_TARGET' // In formation, move to target room
    | 'ATTACK'; // Get in formation, travel to target room, attack!
  // | 'RETREAT'; // In target room, but need to back off towers

  /**
   * Room adjacent to target room that we travel to first to get in squad formation,
   * will be adjacent to target room using Game.map.findRoute()
   */
  groupRoom?: string;

  /** Anchor direction */
  anchor?: AnchorDirection;
}

export interface SquadsProcessData extends ColonySubProcessData {}

/** Handles running ALL squads this colony currently has */
export class SquadsProcess extends ColonySubProcess<SquadsProcessData> {
  type: ProcessType = 'SQUADS';

  run() {
    if (!this.colony || !this.getColonyProcess()) {
      this.complete = true;
      return;
    }

    next_squad: for (const squadId in this.colony.squads) {
      const squad = this.colony.squads[squadId];

      // Remove dead creeps
      squad.creeps = squad.creeps.filter(name => !!Game.creeps[name]);

      const creeps = squad.creeps.map(name => Game.creeps[name]);

      // Initialize state
      if (!squad.state) squad.state = 'SPAWNING';

      console.log(JSON.stringify(squad, null, 2));

      if (squad.state === 'SPAWNING') {
        for (const creep of creeps) {
          creep.say('spawning');
          // Mark this creep as in a squad so no lifetime process,
          // otherwise it'll get recycled by creep management process
          if (!creep.memory.squad) creep.memory.squad = squadId;
        }

        if (creeps.length === squad.size) {
          if (!creeps.find(creep => creep.spawning)) {
            // Transition to next state once all creeps are fully spawned
            squad.state = 'RENEWING';
          }
        } else {
          // Need to spawn more
          const creepName = this.spawnCreep(
            this.name + squadId,
            'Q',
            squadTypes[squad.type],
            config.priority.FILLER - 1,
            this.name,
            { notify: false }
          );

          if (creepName) {
            squad.creeps.push(creepName);
          }

          // TODO: Move creeps out of the way while they wait
          // for (const creep of creeps) {
          //   const center =
          //     this.colony.roomPlanner.bunkerCenter ||
          //     new RoomPosition(25, 25, this.colony.roomName);
          //   if (creep.pos.inRangeTo(center, 6)) {
          //     creep.flee(center, { range: 8 });
          //   }
          // }
        }
      }

      if (squad.state === 'RENEWING') {
        creeps.forEach(creep => creep.say('renewing'));
        // TODO
        squad.state = 'BOOSTING';
      }

      if (squad.state === 'BOOSTING') {
        creeps.forEach(creep => creep.say('boosting'));
        // TODO
        squad.state = 'READY';
      }

      if (squad.state === 'READY') {
        if (!creeps.length) {
          console.log('Squad', squadId, 'died');
          this.colony.removeSquad(squadId);
          continue next_squad;
        }

        if (!squad.attackState) {
          squad.attackState = 'TRAVEL_GROUP';
        }

        if (squad.attackState === 'TRAVEL_GROUP') {
          // Find a grouping room if we don't have one yet
          if (!squad.groupRoom) {
            squad.groupRoom = this.findGroupingRoom(squad.targetRoom);
          }

          // Travel to grouping room, or switch to next state if all creeps are there
          if (
            creeps.find(
              creep =>
                creep.room.name !== squad.groupRoom || creep.pos.isNearEdge(2)
            )
          ) {
            // Move to grouping room in snake formation
            creeps.forEach(creep => creep.say('🐍', true));

            return snakeMove(
              creeps,
              new RoomPosition(25, 25, squad.groupRoom),
              {
                range: 19, // Move just inside grouping room enough for snake tail to be > 2 from edge
              }
            );
          } else {
            squad.attackState = 'ATTACK';
            creeps.forEach(creep => creep.say('attack!'));
          }
        }

        if (squad.attackState === 'ATTACK') {
          const useSquadFormation = creeps.length > 2;

          if (!squad.anchor) squad.anchor = TOP_LEFT;
          const anchor = squad.anchor;

          // Get in squad formation, or snake if 2 or less left in squad
          if (useSquadFormation && !inSquadFormation(creeps, anchor)) {
            return formSquad(creeps, anchor);
          } else if (!useSquadFormation && !inSnakeFormation(creeps)) {
            if (isNthTick(2) && !creeps[0].pos.isNearEdge(3)) {
              creeps[0].travelToRoom(squad.targetRoom);
            }
            return formSnake(creeps);
          }

          // In formation at this point, either squad or snake

          // If we're still in grouping room, move to attack room
          if (
            creeps.find(
              creep =>
                creep.room.name !== squad.targetRoom || creep.pos.isNearEdge(1)
            )
          ) {
            if (useSquadFormation) {
              if (
                squadMove(
                  creeps,
                  new RoomPosition(25, 25, squad.targetRoom),
                  anchor,
                  {
                    range: 20,
                  }
                ) === false
              ) {
                this.switchAnchor(squad, creeps);
              }
            } else {
              snakeMove(creeps, new RoomPosition(25, 25, squad.targetRoom), {
                range: 20,
              });
            }
            return;
          }

          creeps[0]?.say('anchor');

          // In formation and in target room, attack!

          // TODO: Actually find target and handle attacking/healing as well
          const target = Game.rooms[squad.targetRoom]?.find(FIND_FLAGS)[0];

          if (target) {
            if (
              creeps.find(
                creep => !creep.pos.inRangeTo(target, creeps.length > 1 ? 2 : 1)
              )
            ) {
              if (useSquadFormation) {
                if (
                  squadMove(creeps, target.pos, anchor, { range: 1 }) === false
                ) {
                  this.switchAnchor(squad, creeps);
                }
              } else {
                snakeMove(creeps, target.pos, { range: 1 });
              }
            } else {
              creeps[0].say('👍');
            }
          } else {
            creeps[0].say('no flag');
          }
        }
      }
    }
  }

  private switchAnchor(squad: SquadMemory, creeps: Creep[]): void {
    let newAnchorDir: AnchorDirection;

    if (squad.anchor === TOP_LEFT) {
      newAnchorDir = BOTTOM_RIGHT;
    } else {
      newAnchorDir = TOP_LEFT;
    }

    const oldAnchor = creeps[0];
    const newAnchor = creeps[squad.size - 1];

    oldAnchor.say('old');
    newAnchor?.say('new');

    if (oldAnchor && newAnchor) {
      // Easy, just swap
      oldAnchor.move(oldAnchor.pos.getDirectionTo(newAnchor));
      newAnchor.move(newAnchor.pos.getDirectionTo(oldAnchor));
    } else {
      const oldAnchorNewPosXY = squadFormationOffsets[newAnchorDir][0];
      const oldAnchorNewPos = new RoomPosition(
        clamp(oldAnchor.pos.x + oldAnchorNewPosXY.x, 0, 49),
        clamp(oldAnchor.pos.y + oldAnchorNewPosXY.y, 0, 49),
        oldAnchor.pos.roomName
      );
      oldAnchor.move(oldAnchor.pos.getDirectionTo(oldAnchorNewPos));
    }

    squad.anchor = newAnchorDir;
  }

  private findGroupingRoom(targetRoom: string): string {
    let route = Game.map.findRoute(this.colony!.roomName, targetRoom, {
      routeCallback: roomName => {
        if (Memory.rooms[roomName]?.avoid) return Infinity;
        return 1;
      },
    });

    if (route === ERR_NO_PATH) {
      // Recompute a more dangerous path
      route = Game.map.findRoute(this.colony!.roomName, targetRoom);

      if (route === ERR_NO_PATH) {
        console.log(
          'COULD NOT FIND GROUPING ROOM FOR SQUAD, USING TARGET ROOM'
        );
        return targetRoom;
      }
    }

    // Too close, group in colony room instead
    if (route.length < 2) {
      return this.colony!.roomName;
    }

    // Second to last room of path will be adjacent to target room
    return route.slice(-2, -1)[0].room;
  }
}
