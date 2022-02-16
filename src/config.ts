import {
  ColonyProcessType,
  LifetimeProcessType,
  ManagementProcessType,
  ProcessType,
  SystemProcessType,
} from 'pos/processes';
import { isMMO, isPserver, isSim } from 'utils';

const ticks: { [procType in ProcessType]?: number | false } = {
  MARKET: 100,
  CREEP_MGMT: 20,
  CONSTRUCTION_MGMT: 20,
  TRANSPORTER: 6, // Controller transporters get this * 2
  MASON: 12, // Match controller transporters
  BUILDER: 8, // Slightly less than controller transporters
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
  CREEP_MGMT: 85,
  SPAWN_QUEUE: 84,
  LINK_QUEUE: 83,
  // Any managers that spawn creeps must be lower priority than SPAWN_QUEUE
  DEFENSE_MGMT: 79,
  CONSTRUCTION_MGMT: 78,
  ENERGY_MGMT: 76,
  SQUADS: 75,
  SOURCE: 74,
  MINERAL: 73,
  ALCHEMY: 73,
  CONTROLLER_MGMT: 72,
  OUTPOSTS_MGMT: 71,
  RESERVATION_MGMT: 70,

  EMPIRE: 69,
  MARKET: 68,
  EXPANSION: 68,

  FILLER: 67,
  OPERATOR: 66,
  ALCHEMIST: 66,
  MASON: 65,
  DEFENDER: 65,
  ASSASSIN: 64,
  GUARD: 64,
  HARVESTER: 64,
  MINERAL_HARVESTER: 64,
  TRANSPORTER: 63,
  RESERVER: 61,
  BUILDER: 60,
  UPGRADER: 60,
  SCOUT: 50,
};

export const config = {
  /** Construction site limit for a single colony */
  MAX_CONSTRUCTION_SITES: 3,

  /** When to start building ramparts */
  RAMPARTS_RCL: 6,

  /** Tick intervals to suspend for to save CPU */
  ticks,

  /** Process run priority (and base spawn priority for lifetime processes) */
  priority,

  /** Ally usernames */
  ALLIES: ['iiF', 'Xephael'],

  /** Should colonies reserve outposts for mining? */
  USE_OUTPOSTS:
    isPserver() || (isMMO() && Game.shard && Game.shard.name !== 'shard3'),

  /** Number of ticks to abandon an outpost for after hostiles detected (not Invaders) */
  ABANDON_OUTPOSTS_TICKS: 1500,

  /** Lower threshold for deeming a link "empty" and ready to receive energy */
  MIN_LINK_ENERGY: 200,

  /** Upper threshold for deeming a link "full" and ready to transfer energy */
  MAX_LINK_ENERGY: 700,

  /** Save stats to memory for Grafana */
  EXPORT_STATS: !isSim() && !isPserver(),

  constructionRcls: {
    [STRUCTURE_ROAD]: 4,
  },
};
