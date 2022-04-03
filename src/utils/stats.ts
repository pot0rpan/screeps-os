import { ColonyBudgetKey } from 'classes/Budget';
import { config } from 'config';
import { Kernel } from 'pos/os/Kernel';
import { LifetimeProcessType, ProcessType } from 'pos/processes';
import { isNthTick } from 'utils';
import { average } from './calculations/math';
import { isMyRoom } from './room';

// Call this function at the end of your main loop
declare global {
  interface Memory {
    stats?: {
      gcl: Record<string, number>;
      rooms: any;
      cpu: Record<string, number>;
      os: {
        processes: number;
        process: { [type in ProcessType]?: { count: number; cpu: number } };
      };
      pixels: number;
      credits: number;
      size: number;
      time: number;
    };
  }
}

export function exportStats(kernel: Kernel) {
  if (!config.EXPORT_STATS || !isNthTick(5)) return;

  const statsCpuStart = Game.cpu.getUsed();

  // Reset stats object
  Memory.stats = {
    gcl: {},
    rooms: {},
    cpu: {},
    os: { processes: 0, process: {} },
    pixels: 0,
    credits: 0,
    size: 0,
    time: 0,
  };

  Memory.stats.time = Game.time;

  // Room stats
  for (const roomName in Game.rooms) {
    const room = Game.rooms[roomName];
    if (isMyRoom(room)) {
      const roomStats: any = (Memory.stats.rooms[roomName] = {
        creep: {},
        budgets: {},
      });

      const spawns = room.find(FIND_MY_SPAWNS);

      roomStats.storageEnergy = room.storage
        ? room.storage.store.energy
        : _.sum(
            spawns[0]?.pos.findInRange(FIND_DROPPED_RESOURCES, 2, {
              filter: res => res.resourceType === RESOURCE_ENERGY,
            }),
            'amount'
          );
      roomStats.terminalEnergy = room.terminal ? room.terminal.store.energy : 0;
      roomStats.energyAvailable = room.energyAvailable;
      roomStats.energyCapacityAvailable = room.energyCapacityAvailable;
      roomStats.controllerProgress = room.controller!.progress;
      roomStats.controllerProgressTotal = room.controller!.progressTotal;
      roomStats.controllerLevel = room.controller!.level;

      roomStats.spawnUtil =
        _.sum(spawns, s => (s.spawning ? 1 : 0)) / (spawns.length || -1);

      const colony = kernel.data.empire.getColony(room.name);
      if (colony) {
        // Creep counts
        const census = colony.census.get();

        for (const type in census) {
          roomStats.creep[type] =
            census[type as LifetimeProcessType]?.length || 0;
        }

        // Budgets
        const budgets = colony.budget.getBudgets();
        for (const key in budgets) {
          roomStats.budgets[key] = budgets[key as ColonyBudgetKey];
        }
        roomStats.budget = colony.budget.getTotalEnergy();
        roomStats.adjBudget = colony.budget.getAdjustedTotalEnergy();
        roomStats.spawningEnergy = colony.budget.energyUsedSpawning();

        // Other stuff
        roomStats.sources = colony.sources.length;
        roomStats.outposts = colony.outpostNames.length;
        roomStats.spawnQueue = Memory.POS.colonies[room.name].spawnQueue.length;

        const ramparts = colony.ramparts;
        roomStats.minRampartHits = ramparts.length
          ? _.min(ramparts, 'hits').hits
          : 0;
        roomStats.maxRampartHits = ramparts.length
          ? _.max(ramparts, 'hits').hits
          : 0;
        roomStats.avgRampartHits = ramparts.length
          ? average(...ramparts.map(r => r.hits))
          : 0;

        roomStats.resources = {};

        for (const resource in room.terminal?.store) {
          roomStats.resources[resource] =
            room.terminal!.store[resource as ResourceConstant];
        }
      }
    }
  }

  // GCL stats
  Memory.stats.gcl.progress = Game.gcl.progress;
  Memory.stats.gcl.progressTotal = Game.gcl.progressTotal;
  Memory.stats.gcl.level = Game.gcl.level;

  // OS stats
  const procNames = new Set(
    Object.keys(kernel.processTable).concat(Object.keys(kernel.cpuTable))
  );

  Memory.stats.os.processes = procNames.size;
  for (const name of procNames) {
    const proc = kernel.getProcess(name);
    if (!proc || proc.suspend) continue;

    if (!Memory.stats.os.process[proc.type]) {
      Memory.stats.os.process[proc.type] = { count: 0, cpu: 0 };
    }

    Memory.stats.os.process[proc.type]!.count++;
    Memory.stats.os.process[proc.type]!.cpu += kernel.cpuTable[name] || 0;
  }

  // CPU stats
  if (typeof Game.cpu.getHeapStatistics === 'function') {
    const heap = Game.cpu.getHeapStatistics();
    Memory.stats.cpu.heapLimit = heap.heap_size_limit;
    Memory.stats.cpu.heapSize =
      heap.total_heap_size + heap.externally_allocated_size;
  }

  Memory.stats.size = RawMemory.get().length;
  Memory.stats.pixels = Game.resources[PIXEL];
  Memory.stats.cpu.limit = Game.cpu.limit;
  Memory.stats.cpu.bucket = Game.cpu.bucket;
  // Memory.stats.cpu.tickLimit = Game.cpu.tickLimit;
  Memory.stats.credits = Game.market.credits;
  Memory.stats.cpu.statsCpu = Game.cpu.getUsed() - statsCpuStart;
  Memory.stats.cpu.used = Game.cpu.getUsed();
}
