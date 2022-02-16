import { Process } from 'pos/os/Process';
import { DropProcess } from './actions/drop';
import { HarvestProcess } from './actions/harvest';
import { MoveProcess } from './actions/move';
import { ColonyProcess } from './colony/colony';
import { InitProcess } from './system/init';
import { LifetimeHarvesterProcess } from './lifetime/harvester';
import { SourceProcess } from './colony/source';
import { SpawnQueueProcess } from './colony/spawnQueue';
import { EnergyManagementProcess } from './colony/energy';
import { ConstructionManagementProcess } from './colony/construction';
import { PickupProcess } from './actions/pickup';
import { TransferProcess } from './actions/transfer';
import { WithdrawProcess } from './actions/withdraw';
import { LifetimeTransporterProcess } from './lifetime/transporter';
import { LifetimeBuilderProcess } from './lifetime/builder';
import { BuildProcess } from './actions/build';
import { LifetimeUpgraderProcess } from './lifetime/upgrader';
import { RepairProcess } from './actions/repair';
import { UpgradeProcess } from './actions/upgrade';
import { ControllerManagementProcess } from './colony/controller';
import { CreepManagementProcess } from './management/creep';
import { ColonyDefenseProcess } from './colony/defense';
import { LifetimeMasonProcess } from './lifetime/mason';
import { AttackProcess } from './actions/attack';
import { LifetimeDefenderProcess } from './lifetime/defender';
import { RecycleProcess } from './actions/recycle';
import { SuicideProcess } from './actions/suicide';
import { LifetimeFillerProcess } from './lifetime/filler';
import { OutpostsManagementProcess } from './colony/outposts';
import { LifetimeScoutProcess } from './lifetime/scout';
import { ReservationManagementProcess } from './colony/reservation';
import { ReserveProcess } from './actions/reserve';
import { LifetimeReserverProcess } from './lifetime/reserver';
import { LifetimeAssassinProcess } from './lifetime/assassin';
import { LifetimeOperatorProcess } from './lifetime/operator';
import { LinkQueueProcess } from './colony/linkQueue';
import { LifetimeMineralHarvesterProcess } from './lifetime/harvesterMineral';
import { MineralProcess } from './colony/mineral';
import { MarketProcess } from './empire/market';
import { EmpireProcess } from './empire/empire';
import { LifetimeAlchemistProcess } from './lifetime/alchemist';
import { AlchemyManagementProcess } from './colony/alchemy';
import { SquadsProcess } from './colony/squads';
import { ExpansionProcess } from './empire/expansion';
import { GetBoostedProcess } from './actions/getBoosted';
import { LifetimeGuardProcess } from './lifetime/guard';

export type SystemProcessType = 'INIT';

export type ManagementProcessType =
  | 'ENERGY_MGMT'
  | 'CONSTRUCTION_MGMT'
  | 'CONTROLLER_MGMT'
  | 'CREEP_MGMT'
  | 'DEFENSE_MGMT'
  | 'OUTPOSTS_MGMT'
  | 'RESERVATION_MGMT'
  | 'EMPIRE'
  | 'MARKET'
  | 'EXPANSION';

export type ColonyProcessType =
  | 'COLONY'
  | 'SOURCE'
  | 'SPAWN_QUEUE'
  | 'LINK_QUEUE'
  | 'MINERAL'
  | 'ALCHEMY'
  | 'SQUADS';

type BasicProcessType =
  | 'MOVE'
  | 'HARVEST'
  | 'DROP'
  | 'PICKUP'
  | 'TRANSFER'
  | 'WITHDRAW'
  | 'BUILD'
  | 'REPAIR'
  | 'UPGRADE'
  | 'ATTACK'
  | 'RECYCLE'
  | 'SUICIDE'
  | 'RESERVE'
  | 'GET_BOOSTED';

export type LifetimeProcessType =
  | 'HARVESTER'
  | 'MINERAL_HARVESTER'
  | 'TRANSPORTER'
  | 'BUILDER'
  | 'UPGRADER'
  | 'MASON'
  | 'DEFENDER'
  | 'FILLER'
  | 'SCOUT'
  | 'RESERVER'
  | 'ASSASSIN'
  | 'OPERATOR'
  | 'ALCHEMIST'
  | 'GUARD';

export type ProcessType =
  | SystemProcessType
  | ManagementProcessType
  | ColonyProcessType
  | BasicProcessType
  | LifetimeProcessType;

export interface ProcessData {}

// Can't figure out what the type needs to be, so settling for `any`
// It still errors if the keys are missing, so just don't be dumb and assign a Process class
export const processClasses: Record<ProcessType, typeof Process | any> = {
  // System
  INIT: InitProcess,

  // Colony
  COLONY: ColonyProcess,
  SOURCE: SourceProcess,
  SPAWN_QUEUE: SpawnQueueProcess,
  LINK_QUEUE: LinkQueueProcess,
  MINERAL: MineralProcess,
  ALCHEMY: AlchemyManagementProcess,
  SQUADS: SquadsProcess,

  // Management
  ENERGY_MGMT: EnergyManagementProcess,
  CONTROLLER_MGMT: ControllerManagementProcess,
  CONSTRUCTION_MGMT: ConstructionManagementProcess,
  CREEP_MGMT: CreepManagementProcess,
  DEFENSE_MGMT: ColonyDefenseProcess,
  OUTPOSTS_MGMT: OutpostsManagementProcess,
  RESERVATION_MGMT: ReservationManagementProcess,
  EMPIRE: EmpireProcess,
  MARKET: MarketProcess,
  EXPANSION: ExpansionProcess,

  // Basic
  MOVE: MoveProcess,
  HARVEST: HarvestProcess,
  DROP: DropProcess,
  PICKUP: PickupProcess,
  TRANSFER: TransferProcess,
  WITHDRAW: WithdrawProcess,
  BUILD: BuildProcess,
  REPAIR: RepairProcess,
  UPGRADE: UpgradeProcess,
  ATTACK: AttackProcess,
  RECYCLE: RecycleProcess,
  SUICIDE: SuicideProcess,
  RESERVE: ReserveProcess,
  GET_BOOSTED: GetBoostedProcess,

  // Lifetime
  HARVESTER: LifetimeHarvesterProcess,
  MINERAL_HARVESTER: LifetimeMineralHarvesterProcess,
  TRANSPORTER: LifetimeTransporterProcess,
  BUILDER: LifetimeBuilderProcess,
  UPGRADER: LifetimeUpgraderProcess,
  MASON: LifetimeMasonProcess,
  DEFENDER: LifetimeDefenderProcess,
  FILLER: LifetimeFillerProcess,
  SCOUT: LifetimeScoutProcess,
  RESERVER: LifetimeReserverProcess,
  ASSASSIN: LifetimeAssassinProcess,
  OPERATOR: LifetimeOperatorProcess,
  ALCHEMIST: LifetimeAlchemistProcess,
  GUARD: LifetimeGuardProcess,
};
