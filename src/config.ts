import {
  ColonyProcessType,
  LifetimeProcessType,
  ManagementProcessType,
  ProcessType,
  SystemProcessType,
} from 'pos/processes';
import { isSim } from 'utils';

const ticks: { [procType in ProcessType]?: number | false } = {
  CREEP_MGMT: 20,
  CONSTRUCTION_MGMT: 30,
  TRANSPORTER: 6,
};

const priority: {
  [procType in
    | SystemProcessType
    | ManagementProcessType
    | ColonyProcessType
    | LifetimeProcessType]: number;
} = {
  INIT: 99,
  COLONY: 90,
  CREEP_MGMT: 80,
  SPAWN_QUEUE: 80,
  // Any managers that spawn creeps must be lower priority than SPAWN_QUEUE
  DEFENSE_MGMT: 79,
  CONSTRUCTION_MGMT: 78,
  ENERGY_MGMT: 76,
  SOURCE: 74,
  CONTROLLER_MGMT: 72,
  OUTPOSTS_MGMT: 71,
  RESERVATION_MGMT: 70,

  FILLER: 66,
  MASON: 65,
  DEFENDER: 65,
  ASSASSIN: 64,
  HARVESTER: 64,
  TRANSPORTER: 63,
  RESERVER: 63,
  BUILDER: 60,
  UPGRADER: 60,
  SCOUT: 50,
};

export const config = {
  /** Construction site limit for a single colony */
  MAX_CONSTRUCTION_SITES: 5,

  /** When to switch from min cut to bunker ramparts */
  BUNKER_RCL: 6,

  /** Tick intervals to suspend for to save CPU */
  ticks,

  /** Process run priority (and base spawn priority for lifetime processes) */
  priority,

  /** Ally usernames */
  ALLIES: ['iiF', 'Xephael'],

  /** Should colonies reserve outposts for mining? */
  USE_OUTPOSTS: !isSim(),

  /** Number of ticks to abandon an outpost after hostiles detected (not Invaders) */
  ABANDON_OUTPOSTS_TICKS: 50000,
};
