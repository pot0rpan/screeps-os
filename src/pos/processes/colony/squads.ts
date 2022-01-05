import { ProcessType } from '..';
import { config } from 'config';
import { CreepType } from 'classes/CreepBuilder';
import { ColonySubProcess, ColonySubProcessData } from './colony';
import {
  AnchorDirection,
  closestSquadPosition,
  formSnake,
  formSquad,
  inSnakeFormation,
  inSquadFormation,
  snakeMove,
  squadFormationOffsets,
  squadMove,
} from 'utils/squads';
import { clamp } from 'utils';
import { healSquad } from 'utils/combat/squad';
import { cacheForTicks } from 'utils/cache';
import { packPos } from 'utils/packrat';

declare global {
  interface CreepMemory {
    squad?: string;
  }
}

/** Only switch max once every N ticks */
const SWITCH_ANCHOR_TICKS = 5;

export type SquadType = 'blinky';
export type SquadNum = 2 | 4;

const squadTypes: Record<SquadType, CreepType> = {
  blinky: 'blinker',
};

const maxSquadRange: Record<SquadType, number> = {
  blinky: 3,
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

  /** [Tick, Packed target position] */
  targetPos?: [number, string];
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

    if (!Object.keys(this.colony.squads).length) return;

    this.fixPartialSquads();

    next_squad: for (const squadId in this.colony.squads) {
      const squad = this.colony.squads[squadId];

      // Remove dead creeps
      squad.creeps = squad.creeps.filter(name => !!Game.creeps[name]);

      const creeps = squad.creeps.map(name => Game.creeps[name]);

      // Initialize state
      if (!squad.state) squad.state = 'SPAWNING';

      console.log(JSON.stringify(squad, null, 2));

      // Only spawn for a single squad at a time
      let isAnySquadSpawning = false;

      if (squad.state === 'SPAWNING') {
        if (isAnySquadSpawning) {
          continue next_squad;
        }
        isAnySquadSpawning = true;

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

            snakeMove(creeps, new RoomPosition(25, 25, squad.groupRoom), {
              range: 19, // Move just inside grouping room enough for snake tail to be > 2 from edge
            });
            continue next_squad;
          } else {
            squad.attackState = 'ATTACK';
            creeps.forEach(creep => creep.say('attack!'));
          }
        }

        if (squad.attackState === 'ATTACK') {
          const useSquadFormation = creeps.length > 2;

          if (!squad.anchor) squad.anchor = TOP_LEFT;
          const anchor = squad.anchor;

          // Always heal
          const isHealed = healSquad(creeps);

          // Get in squad formation, or snake if 2 or less left in squad
          if (useSquadFormation && !inSquadFormation(creeps, anchor)) {
            formSquad(creeps, anchor);
            continue next_squad;
          } else if (!useSquadFormation && !inSnakeFormation(creeps)) {
            // if (isNthTick(2) && !creeps[0].pos.isNearEdge(3)) {
            //   creeps[0].travelToRoom(squad.targetRoom);
            // }
            formSnake(creeps);
            continue next_squad;
          }

          // In formation at this point, either squad or snake

          const inTargetRoom = _.all(
            creeps,
            creep =>
              creep.room.name === squad.targetRoom && !creep.pos.isNearEdge(1)
          );

          // If we're still in grouping room, move to attack room
          if (!inTargetRoom) {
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
            continue next_squad;
          }

          creeps[0]?.say('anchor');

          // In formation and in target room, attack!

          // Retreat if we can't outheal the damage
          if (!isHealed) {
            creeps.forEach(creep => creep.say('RETREAT'));

            squadMove(
              creeps,
              new RoomPosition(25, 25, squad.groupRoom!),
              squad.anchor,
              { range: 20 }
            );

            continue next_squad;
          }

          // TODO: Actually find target and attack
          const targets = Game.rooms[squad.targetRoom]?.find(FIND_FLAGS);

          if (!targets.length) {
            creeps.forEach(creep => creep.say('...'));
            continue next_squad;
          }

          let range = 0;
          while (range < maxSquadRange[squad.type]) {
            range++;
            console.log('checking range:', range);

            next_target: for (const target of targets) {
              console.log('checking target:', target);

              // Find closest open spot for this squad
              const openPos = closestSquadPosition(
                target.pos,
                anchor,
                creeps.map(creep => creep.name),
                range
              );

              if (!openPos) continue next_target;

              squad.targetPos = [Game.time, packPos(openPos)];

              console.log('target and attack position found');

              // Are we already in range?
              if (
                creeps.find(
                  creep =>
                    !creep.pos.inRangeTo(
                      target,
                      range + (creeps.length === 1 ? 0 : 1)
                    )
                )
              ) {
                if (useSquadFormation) {
                  if (
                    squadMove(creeps, openPos, anchor, {
                      range: 0,
                    }) === false
                  ) {
                    this.switchAnchor(squad, creeps);
                  }
                } else {
                  snakeMove(creeps, openPos, {
                    range: 0,
                  });
                }
              } else {
                creeps[0].say('👍');
              }

              continue next_squad;
            }
          }
        }
      }
    }
  }

  private switchAnchor(squad: SquadMemory, creeps: Creep[]): void {
    return cacheForTicks(
      '' + creeps + squad.anchor,
      SWITCH_ANCHOR_TICKS,
      () => {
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
    );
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

  /**
   * Moves creeps between squads to make as many full ones as we can.
   * Will only actually switch creeps if they're close enough, so it doesn't have to travel alone and die
   */
  private fixPartialSquads(): void {
    const squads: (SquadMemory & { id: string })[] = Object.keys(
      this.colony!.squads
    ).map(id => ({
      id,
      ...this.colony!.squads[id],
    }));

    // Sort by lowest number of creeps first
    const partialSquads = _.filter(
      squads,
      squad => squad.state === 'READY' && squad.creeps.length !== squad.size
    ).sort((a, b) => a.creeps.length - b.creeps.length);

    // Do nothing if none or only 1 squad is missing creeps
    if (partialSquads.length <= 1) return;

    // Group by the room the anchor is in
    const squadsByRoom = _.groupBy(
      partialSquads,
      squad => Game.creeps[squad.creeps[0]].room.name
    );

    // We have 2+ partial squads at this point,
    // Move creeps to most full squad until full, then continue to next room
    // only move creeps that are within 2 to minimize lone creeps dying when trying to switch squads
    for (const roomName in squadsByRoom) {
      const squadsInRoom = squadsByRoom[roomName];
      // If only 1 partial squad in the room, do nothing and leave it partial
      if (squadsInRoom.length <= 1) continue;

      // 2+ partial squads are in this room, move closest creeps to most full squad
      const [mostFull, ...others] = squadsInRoom.sort(
        (a, b) => a.creeps.length - b.creeps.length
      );

      const anchorPos = Game.creeps[mostFull.creeps[0]].pos;
      let openSpots = mostFull.size - mostFull.creeps.length;
      let otherCreeps = _.flatten(others.map(squad => squad.creeps))
        .map(name => Game.creeps[name])
        .filter(creep => creep.pos.inRangeTo(anchorPos, 2));

      while (openSpots > 0 && otherCreeps.length > 0) {
        const creepToMove = otherCreeps.shift()!;

        const oldSquadId = squadsInRoom.find(squad =>
          squad.creeps.includes(creepToMove.name)
        )?.id;

        if (!oldSquadId) continue; // Should never happen but just in case

        // Remove from its current squad
        this.colony!.squads[oldSquadId].creeps = this.colony!.squads[
          oldSquadId
        ].creeps.filter(name => name !== creepToMove.name);

        // Add to its new squad
        this.colony!.squads[mostFull.id].creeps.push(creepToMove.name);
        creepToMove.memory.squad = mostFull.id;

        openSpots--;
      }
    }
  }
}
