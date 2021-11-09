import { ProcessType } from 'pos/processes';

const ticks: { [procType in ProcessType]: number | false } = {
  INIT: 90,
  ENERGY_MGMT: false,
  CONSTRUCTION_MGMT: 50,
  CONTROLLER_MGMT: false,
  CREEP_MGMT: false, // 50
  DEFENSE_MGMT: false,
  COLONY: false,
  SOURCE: false,
  SPAWN_QUEUE: false,
  MOVE: false,
  HARVEST: false,
  DROP: false,
  PICKUP: false,
  TRANSFER: false,
  WITHDRAW: false,
  BUILD: false,
  REPAIR: false,
  UPGRADE: false,
  ATTACK: false,
  RECYCLE: false,
  SUICIDE: false,
  HARVESTER: false,
  TRANSPORTER: 6,
  BUILDER: false,
  UPGRADER: false,
  MASON: false,
  DEFENDER: false,
  FILLER: false,
};

const priority: { [procType in ProcessType]: number } = {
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

  FILLER: 66,
  MASON: 65,
  DEFENDER: 65,
  HARVESTER: 64,
  TRANSPORTER: 63,
  BUILDER: 60,
  UPGRADER: 60,

  ATTACK: 59,
  MOVE: 50,
  HARVEST: 50,
  DROP: 50,
  PICKUP: 50,
  TRANSFER: 50,
  WITHDRAW: 50,
  BUILD: 50,
  REPAIR: 50,
  UPGRADE: 50,
  RECYCLE: 50,
  SUICIDE: 50,
};

export const config = {
  /** Construction site limit for a single colony */
  MAX_CONSTRUCTION_SITES: 5,

  /** When to switch from min cut to bunker ramparts */
  BUNKER_RCL: 6,

  /** Tick intervals to save CPU */
  ticks,

  /** Process run priority (and base spawn priority for lifetime processes) */
  priority,

  /** Ally usernames */
  ALLIES: ['iiF', 'Xephael'],
};
