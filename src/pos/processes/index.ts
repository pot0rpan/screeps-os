import { Process } from 'pos/Process';
import { ColonyProcess } from './colony';
import { InitProcess } from './init';

export type ProcessType = 'INIT' | 'COLONY';

export interface ProcessData {}

export const processClasses: Record<ProcessType, typeof Process> = {
  INIT: InitProcess,
  COLONY: ColonyProcess,
};
