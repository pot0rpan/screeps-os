import { ColonyMemory } from 'classes/Colony';
import { Empire } from 'classes/Empire';
import { Process, SerializedProcess } from './Process';
import { processClasses, ProcessData, ProcessType } from '../processes';
import { Logger } from 'utils/Logger';
import { config } from 'config';
import { resetMemory } from 'utils';
import { FlagCache } from 'classes/FlagCache';
import { ErrorMapper } from 'utils/ErrorMapper';

declare global {
  interface Memory {
    POS: {
      processTable: SerializedProcess[];
      colonies: { [roomName: string]: ColonyMemory };
      throw?: boolean;
    };
  }
}

interface KernelSharedData {
  empire: Empire;
}

export class Kernel {
  /** CPU limit for this tick */
  private limit = 0;

  /** Actual Process objects for each current process */
  readonly processTable: { [name: string]: Process } = {};

  /** List of process names yet to run this tick, sorted by highest priority */
  private toRunProcesses: string[] = [];

  cpuTable: { [name: string]: number } = {};

  /** Global data accessible anywhere */
  public data: KernelSharedData;

  public logger: Logger;

  constructor() {
    console.log('--------------------- Global Reset ---------------------');

    // Initialize memory
    if (!Memory.POS) {
      // Reset ALL memory
      resetMemory();
      Memory.POS = { processTable: [], colonies: {} };
    }

    // Initialize shared data
    this.data = { empire: new Empire(this) };

    this.logger = new Logger('Kernel');

    this.loadProcessTable();

    this.spawnProcess('INIT', 'INIT', config.priority.INIT, {});
  }

  public setCpuLimit(): void {
    // Undefined in sim
    if (Game.cpu.limit === undefined) {
      this.limit = 20;
      return;
    }

    const bucketMin = 100;
    const consecutiveTicks = 20;

    // Vary limit based on bucket
    this.limit = Math.min(
      Game.cpu.limit + (Game.cpu.bucket - bucketMin) / consecutiveTicks,
      Game.cpu.tickLimit - 10
    );
  }

  /** Load and initialize processes from memory upon global reset */
  private loadProcessTable(): void {
    // Sort by highest priority to get parent created before children
    for (const proc of Memory.POS!.processTable.sort(
      (a, b) => b.priority - a.priority
    )) {
      this.processTable[proc.name] = new processClasses[proc.type](proc, this);
    }
  }

  /** Start a process */
  public spawnProcess<T extends ProcessData>(
    type: ProcessType,
    name: string,
    priority: number,
    data: T,
    parent?: string
  ): void {
    this.logger.debug('Spawning process:', name);

    const process = new processClasses[type](
      {
        type,
        name,
        priority,
        data,
        parent,
        suspend: false,
        ticked: Game.time - 1,
      },
      this
    );

    this.processTable[name] = process;
    this.toRunProcesses = [];
  }

  public spawnProcessIfNotExists<T extends ProcessData>(
    type: ProcessType,
    name: string,
    priority: number,
    data: T,
    parent?: string
  ): void {
    if (!this.hasProcess(name)) {
      this.spawnProcess(type, name, priority, data, parent);
    }
  }

  public getProcess<T extends ProcessData = ProcessData>(
    name: string
  ): Process<T> | undefined {
    return this.processTable[name] as Process<T> | undefined;
  }

  public hasProcess(name: string): boolean {
    return !!this.getProcess(name);
  }

  /** Are we under the CPU limit for this tick? */
  public underLimit(): boolean {
    return Game.cpu.getUsed() < this.limit;
  }

  /** Are there still processes to run this tick? */
  public needsToRun(): boolean {
    if (this.toRunProcesses.length > 0) {
      return true;
    } else {
      return this.getProcessesToRun().length > 0;
    }
  }

  private getProcessesToRun(): Process[] {
    return _.filter(
      this.processTable,
      proc => proc.ticked !== Game.time && proc.suspend === false
    );
  }

  /**
   * Returns the highest priority process and removes it from this.toRunProcesses.
   * Adds 1 to priority for each tick the proc hasn't been able to run due to CPU limit
   */
  private getHighestProcess(): Process {
    const toRunProcesses = this.getProcessesToRun();

    const sorted = toRunProcesses.sort(
      (a, b) =>
        b.priority +
        (Game.time - b.ticked) -
        (a.priority + (Game.time - a.ticked))
    );
    this.toRunProcesses = sorted.map(proc => proc.name);

    const name = this.toRunProcesses.shift()!;

    return this.processTable[name!];
  }

  /** Runs the highest priority process and removes it from this.toRunProcesses */
  public runProcess(): string {
    const process = this.getHighestProcess();

    this.logger.debug('Running process:', process);

    const cpu = Game.cpu.getUsed();

    try {
      process.run();
    } catch (e) {
      this.logger.error('PROCESS CRASHED:', process);
      if (Memory.POS.throw) {
        throw e;
      } else {
        this.logger.error(e);
        if (e instanceof Error) {
          ErrorMapper.printStackTrace(e);
        }
      }
    }

    this.cpuTable[process.name] = Game.cpu.getUsed() - cpu;
    process.ticked = Game.time;
    return process.name;
  }

  public init(): void {
    this.cpuTable = {};
    this.toRunProcesses = [];
  }

  /** Prepare for end of tick
   * - Filter out completed processes and resume their parent if available
   * - Serialize processes to memory in case of global reset next tick
   */
  public cleanup(): void {
    this.visualize();

    const serializedProcs: SerializedProcess[] = [];

    for (const name in this.processTable) {
      const proc = this.processTable[name];

      if (proc.complete) {
        proc.resumeParent();
        delete this.processTable[name];
        this.logger.debug('Process ended:', proc);
      } else {
        // Handle suspend
        if (proc.suspend !== false) {
          // Set to current tick every tick this process is suspended
          // Otherwise this process gets an unnecessary priority boost next time it runs
          proc.ticked = Game.time;

          if (typeof proc.suspend === 'number') {
            // Decrement if number, remove when reaches 0
            proc.suspend--;

            if (proc.suspend <= 0) {
              proc.suspend = false;
            }
          } else if (typeof proc.suspend === 'string') {
            // If string and the process it's waiting for doesn't exist, remove
            const suspendProc = this.getProcess(proc.suspend);

            if (!suspendProc || suspendProc.complete) {
              proc.suspend = false;
            }
          }
        }

        serializedProcs.push(proc.serialize());
      }
    }

    Memory.POS.processTable = serializedProcs;
  }

  private visualize(): void {
    if (!FlagCache.getByType('VISUALIZE_PROCS').length) {
      return;
    }

    const procs = Object.entries(this.processTable)
      .sort((a, b) => b[1].priority - a[1].priority)
      .map(([name, proc]) => ({
        name,
        suspend: proc.suspend,
        priority: proc.priority,
        cpu: (this.cpuTable[proc.name] ?? 0).toFixed(2),
        ticked: proc.ticked,
      }));

    const visual = new RoomVisual();
    let y = 1;

    for (const proc of procs) {
      visual.text(
        proc.priority +
          ' (' +
          (proc.suspend ? '+0' : '+' + (Game.time - proc.ticked)) +
          ') - ' +
          proc.cpu +
          ' - ' +
          proc.name,
        1,
        y,
        {
          align: 'left',
          color: proc.suspend
            ? proc.ticked === Game.time
              ? '#dd44ff'
              : '#4488ff'
            : proc.ticked < Game.time
            ? '#ff4488'
            : undefined,
          font: 0.4,
          opacity: 0.3,
        }
      );
      y += 0.5;
    }
  }
}
