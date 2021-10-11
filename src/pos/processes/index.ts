import { Process } from 'pos/os/Process';
import { DropProcess } from './actions/drop';
import { HarvestProcess } from './actions/harvest';
import { MoveProcess } from './actions/move';
import { ColonyProcess } from './colony/colony';
import { InitProcess } from './system/init';
import { LifetimeHarvesterProcess } from './lifetime/harvester';
import { SourceProcess } from './colony/source';
import { SpawnQueueProcess } from './colony/spawnQueue';

type BasicProcessTypes =
  | 'INIT'
  | 'COLONY'
  | 'SOURCE'
  | 'SPAWN_QUEUE'
  | 'MOVE'
  | 'HARVEST'
  | 'DROP';

type LifetimeProcessTypes = 'HARVESTER';

export type ProcessType = BasicProcessTypes | LifetimeProcessTypes;

export interface ProcessData {}

export const processClasses: Record<ProcessType, typeof Process> = {
  // Basic
  INIT: InitProcess,
  COLONY: ColonyProcess,
  SOURCE: SourceProcess,
  SPAWN_QUEUE: SpawnQueueProcess,
  MOVE: MoveProcess,
  HARVEST: HarvestProcess,
  DROP: DropProcess,

  // Lifetime
  HARVESTER: LifetimeHarvesterProcess,
};
