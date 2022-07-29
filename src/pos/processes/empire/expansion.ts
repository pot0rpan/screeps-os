import { FlagCache } from 'classes/FlagCache';
import { MineralProto, RoomIntel } from 'classes/RoomIntel';
import { config } from 'config';
import { Process } from 'pos/os/Process';
import { BUNKER_SIZE } from 'stamps/interpreter';
import { clamp, isNthTick } from 'utils';
import { cacheForTicks } from 'utils/cache';
import { getReachableAdjacentRooms } from 'utils/calculations/expansion';
import { average } from 'utils/calculations/math';
import { distanceTransform } from 'utils/distanceTransform';
import { isMyRoom } from 'utils/room';
import { ProcessType } from '..';

interface RoomStatsPreliminary {
  roomName: string;
  outposts: string[];
  outpostSources: number;
  mineral: MineralConstant;
}

export class ExpansionProcess extends Process {
  type: ProcessType = 'EXPANSION';

  private CPU_BUFFER = 0.8;

  run() {
    const visualize = this.mapVisuals();

    this.suspend = config.ticks.EXPANSION || 1000;

    if (!this.shouldExpand()) {
      if (!visualize) {
        this.suspend = 200;
      }
      return;
    }

    const bestRoomAnchor = this.findBestRoom();

    if (!bestRoomAnchor) {
      if (!visualize) {
        this.suspend = 200;
      }
      return;
    }

    this.logger.info('FOUND ROOM TO EXPAND TO:', bestRoomAnchor);
    Game.map.visual.circle(bestRoomAnchor, { radius: 1, fill: '#ff00ff' });
    new RoomVisual(bestRoomAnchor.roomName).circle(bestRoomAnchor, {
      radius: 1,
      fill: '#ff00ff',
    });

    // TODO
  }

  shouldExpand(): boolean {
    const colonies = this.kernel.data.empire.colonies;

    // Make sure we aren't at GCL limit
    if (colonies.length >= Game.gcl.level) {
      return false;
    }

    // Make sure we have CPU to spare
    const lastCpu = Memory.stats?.cpu.used || Infinity;
    const cpuPerColony = lastCpu / colonies.length;

    if (lastCpu + cpuPerColony >= Game.cpu.limit * this.CPU_BUFFER) {
      return false;
    }

    // Make sure we don't have too many low RCL colonies already
    for (const colonyName of colonies) {
      if ((Game.rooms[colonyName].controller?.level || 0) < 6) {
        return false;
      }
    }

    return true;
  }

  private findPossibleExpansionRooms(): RoomStatsPreliminary[] {
    const colonies = this.kernel.data.empire.colonies;

    return cacheForTicks('expansion_findBestRoom_possibleRooms', 100, () => {
      const stats: RoomStatsPreliminary[] = [];

      next_room: for (const roomName in Memory.rooms) {
        const mem = Memory.rooms[roomName];

        // Make sure it's scouted and not already taken _by us_
        if (
          !mem.tick ||
          mem.colony ||
          mem.abandoned ||
          (Game.rooms[roomName] && isMyRoom(Game.rooms[roomName]))
        ) {
          continue next_room;
        }

        const intel = new RoomIntel(roomName);

        // Verify unowned controller
        if (
          !intel.controller ||
          intel.controller?.owner?.username ||
          intel.controller?.reservation?.username
        ) {
          continue next_room;
        }

        // Verify 2 sources
        if (intel.sources.length < 2) {
          continue next_room;
        }

        // Verify mineral
        if (!intel.mineral) {
          continue next_room;
        }

        // Make sure it's close enough to an existing high level colony and has safe path
        if (
          !colonies.find(
            colonyRoom =>
              (Game.rooms[colonyRoom]?.controller?.level || 0) >= 6 &&
              Game.map.getRoomLinearDistance(colonyRoom, roomName) <= 8 &&
              Game.map.findRoute(colonyRoom, roomName, {
                routeCallback: r => {
                  if (!Memory.rooms[r]) return Infinity;

                  const rmIntel = new RoomIntel(r);

                  // Avoid rooms owned by other players
                  if (
                    rmIntel.controller?.owner &&
                    rmIntel.controller.owner.username !== Memory.username &&
                    !config.ALLIES.includes(rmIntel.controller.owner.username)
                  ) {
                    return Infinity;
                  }

                  return 1;
                },
              }) !== ERR_NO_PATH
          )
        ) {
          continue next_room;
        }

        // Check adjacent rooms to make sure there are enough open rooms for outposts
        let numAvailableOutpostSources = 0;
        let availableOutposts: string[] = [];
        for (const adjRoomName of getReachableAdjacentRooms(roomName)) {
          const intel = new RoomIntel(adjRoomName);

          // Don't start new colony right next to an already established hostile one
          if (intel.controller?.owner?.username) {
            continue next_room;
          }

          // If not reserved and has sources (not highway), increment count
          if (intel.controller?.reservation?.username) {
            continue;
          }

          numAvailableOutpostSources += intel.sources.length;
          availableOutposts.push(adjRoomName);
        }

        if (numAvailableOutpostSources >= 4) {
          stats.push({
            roomName,
            outposts: availableOutposts,
            outpostSources: numAvailableOutpostSources,
            mineral:
              intel.mineral instanceof Mineral
                ? intel.mineral.mineralType
                : (intel.mineral as MineralProto).type,
          });
        }
      }

      return stats;
    });
  }

  findBestRoom(): RoomPosition | undefined {
    if (Game.cpu.bucket < 1000) return;

    const possibleRooms = this.findPossibleExpansionRooms().sort(
      (a, b) => b.outpostSources - a.outpostSources
    );

    console.log(JSON.stringify(possibleRooms, null, 2));

    if (!possibleRooms.length) {
      this.logger.info('No good rooms found for empire expansion');
      return;
    }

    for (const { roomName } of possibleRooms) {
      Game.map.visual.circle(new RoomPosition(25, 42, roomName), {
        fill: '#ff00ff',
        radius: 4,
      });
    }

    const roomAnchors: { pos: RoomPosition; totalPathDist: number }[] = [];

    // Find bunker placements for each room
    for (const { roomName } of possibleRooms) {
      const anchorPos = this.bestAnchorPos(roomName);
      if (anchorPos) {
        const intel = new RoomIntel(roomName);

        roomAnchors.push({
          pos: anchorPos,
          totalPathDist: _.sum(
            [...intel.sources, intel.controller!],
            dest =>
              PathFinder.search(dest.pos, {
                pos: anchorPos,
                range: BUNKER_SIZE,
              }).cost
          ),
        });
      }
    }

    if (!roomAnchors.length) {
      this.logger.info(
        'No good anchor positions found for empire expansion rooms'
      );
      return;
    }

    return _.min(roomAnchors, 'totalPathDist').pos;
  }

  private bestAnchorPos(roomName: string): RoomPosition | undefined {
    if (!Memory.rooms[roomName]?.tick) return;

    const intel = new RoomIntel(roomName);
    const sources = intel.sources;
    const mineral = intel.mineral!;
    const controller = intel.controller!;
    const avgSourceX = average(...sources.map(source => source.pos.x));
    const avgSourceY = average(...sources.map(source => source.pos.y));
    const avgX = average(avgSourceX, controller.pos.x);
    const avgY = average(avgSourceY, controller.pos.y);

    const idealAnchorPos = new RoomPosition(
      clamp(Math.round(avgX), 1, 48),
      clamp(Math.round(avgY), 1, 48),
      roomName
    );

    console.log('Ideal anchor pos:', idealAnchorPos);

    const distanceMatrix = distanceTransform(
      roomName,
      !!FlagCache.getByType('VISUALIZE_EXPANSION').length
    );

    let possibleAnchors: RoomPosition[] = [];
    let maxDist = 0;

    for (let x = 1 + BUNKER_SIZE; x < 49 - BUNKER_SIZE; x++) {
      for (let y = 1 + BUNKER_SIZE; y < 49 - BUNKER_SIZE; y++) {
        const dist = distanceMatrix.get(x, y);
        if (dist >= BUNKER_SIZE) {
          possibleAnchors.push(new RoomPosition(x, y, roomName));
        }

        if (dist > maxDist) {
          maxDist = dist;
        }
      }
    }

    if (!possibleAnchors.length) {
      this.logger.info(
        roomName,
        'No possible anchor positions found, largest spot:',
        maxDist
      );
      return;
    }

    console.log('Possible anchors:', possibleAnchors);

    // Sort by distance to best anchor pos, closest first
    possibleAnchors = possibleAnchors.sort(
      (a, b) =>
        a.getLinearRangeTo(idealAnchorPos) - b.getLinearRangeTo(idealAnchorPos)
    );

    for (const pos of possibleAnchors) {
      // Dont' get too close to sources/controller/mineral or it may mess up container/link placement
      if (
        mineral.pos.getRangeTo(pos) <= BUNKER_SIZE ||
        controller.pos.getRangeTo(pos) < BUNKER_SIZE + 3 ||
        sources.find(source => source.pos.getRangeTo(pos) <= BUNKER_SIZE)
      ) {
        continue;
      }

      // Found best anchor pos, return it
      return pos;
    }

    return;
  }

  mapVisuals(): boolean {
    const flags = FlagCache.getByType('VISUALIZE_EXPANSION');
    if (!flags.length) return false;

    const vis = Game.map.visual;

    // Put a flashing dot on the room(s) with the flag so we can find it,
    // since only 1 flag needed to show ALL visuals for entire empire
    if (isNthTick(2)) {
      for (const flag of flags) {
        vis.circle(new RoomPosition(42, 42, flag.pos.roomName), {
          fill: '#ffffff',
          radius: 4,
        });
      }
    }

    for (const roomName in Memory.rooms) {
      const mem = Memory.rooms[roomName];
      if (!mem?.tick) continue;
      if (mem?.colony) continue;
      if (Game.rooms[roomName] && isMyRoom(Game.rooms[roomName])) continue;

      vis.text('' + (mem.tick - Game.time), new RoomPosition(25, 25, roomName));
    }

    return true;
  }
}
