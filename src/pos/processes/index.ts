import { Process } from 'pos/Process';
import { DropProcess } from './actions/drop';
import { HarvestProcess } from './actions/harvest';
import { MoveProcess } from './actions/move';
import { ColonyProcess } from './colony';
import { InitProcess } from './init';
import { LifetimeHarvesterProcess } from './lifetime/harvester';
import { SourceProcess } from './source';
import { SpawnQueueProcess } from './spawnQueue';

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
