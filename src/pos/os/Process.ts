import { Kernel } from './Kernel';
import { ProcessData, ProcessType } from '../processes';
import { Logger } from 'utils/Logger';

export interface SerializedProcess {
  type: ProcessType;
  name: string;
  priority: number;
  suspend: boolean | string | number;
  ticked: number;
  data: ProcessData;
  parent?: string;
}

export abstract class Process<T extends ProcessData = ProcessData> {
  /** Must be unique to the class, used for re-inflating with this class from memory */
  type: ProcessType;

  /** Must be fully unique across all processes */
  name: string;

  /** Higher number more likely to run each tick */
  priority: number;

  /** Is the process waiting on something else?
   * - if false, process will run
   * - if true, process won't run until it's true again
   * - if string, should be name of process it's waiting on
   * - if number, it will be decremented each tick until 0, then set to false
   */
  suspend: boolean | string | number = false;

  /** Any data the process needs to store between ticks, must serialize to JSON */
  data: T;

  /** The parent kernel */
  kernel: Kernel;

  /** Last tick this process ran */
  ticked = 0;

  /** Process parent */
  parent: Process | undefined;

  /** Set true to remove process at the end of the tick */
  complete = false;

  /** Kernel logger */
  logger: Logger;

  constructor(proc: SerializedProcess, kernel: Kernel) {
    this.kernel = kernel;
    this.logger = new Logger(proc.name);
    this.name = proc.name;
    this.priority = proc.priority;
    this.suspend = proc.suspend;
    this.data = proc.data as T;
    this.type = proc.type;
    this.ticked = Game.time - 1;

    if (proc.parent) {
      this.parent = kernel.getProcess(proc.parent);
    }

    this.logger.debug(this, 'started');
  }

  abstract run(): void;

  serialize(): SerializedProcess {
    return {
      type: this.type,
      name: this.name,
      priority: this.priority,
      suspend: this.suspend,
      data: this.data,
      parent: this.parent?.name,
      ticked: this.ticked,
    };
  }

  /** Create a new process with this as its parent, suspend this until child is complete */
  fork<T extends ProcessData>(
    processType: ProcessType,
    name: string,
    priority: number,
    data: T
  ) {
    this.kernel.spawnProcess<T>(processType, name, priority, data, this.name);
    this.suspend = name;
  }

  resume(): void {
    this.suspend = false;
  }

  /**
   * Resume parent process, either this tick or next tick
   * @param thisTick Resume parent this tick if it hasn't already ran? Default `true`
   */
  resumeParent(thisTick = true): void {
    if (this.parent) {
      this.parent.resume();
      if (!thisTick) {
        this.parent.ticked = Game.time;
      } else if (this.parent.ticked !== Game.time) {
        this.parent.ticked = Game.time - 1;
      }
    }
  }

  toString(): string {
    return '[Process ' + this.name + ']';
  }
}
