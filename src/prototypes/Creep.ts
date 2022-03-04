import { config } from 'config';
import { LifetimeProcess } from 'pos/processes/lifetime/Lifetime';
import {
  BoostedPartAction,
  getEffectiveBodyparts,
} from 'utils/calculations/bodyParts/getEffectiveBodyParts';
import {
  getStoreResources,
  getAnyStoreResource,
  hasStoreResource,
} from 'utils/store';

declare global {
  interface Creep {
    getCarryingResources(): ResourceConstant[];
    getAnyCarryingResource(): ResourceConstant | undefined;
    isCarrying(resourceType: ResourceConstant): boolean;
    isHostileOwned(): boolean;
    isDangerous(): boolean;
    isViolent(): boolean;
    isInvader(): boolean;
    isSourceKeeper(): boolean;
    isNpc(): boolean;
    getEffectiveBodyparts(
      partType: BodyPartConstant,
      action: BoostedPartAction
    ): number;
    getSpawnTime(): number;
    isScout(): boolean;
    getProcess(): LifetimeProcess | undefined;
    sayBored(): void;
  }

  interface Memory {
    _say?: boolean;
  }
}

export default (() => {
  Creep.prototype.getCarryingResources = function () {
    return getStoreResources(this.store);
  };

  Creep.prototype.getAnyCarryingResource = function () {
    return getAnyStoreResource(this.store);
  };

  Creep.prototype.isCarrying = function (resourceType) {
    return hasStoreResource(this.store, resourceType);
  };

  Creep.prototype.isHostileOwned = function () {
    return (
      this.owner.username !== Memory.username &&
      !config.ALLIES.includes(this.owner.username)
    );
  };

  Creep.prototype.isDangerous = function () {
    return (
      !!this.isViolent() ||
      !!this.getActiveBodyparts(WORK) ||
      !!this.getActiveBodyparts(CLAIM)
    );
  };

  Creep.prototype.isViolent = function () {
    return (
      !!this.getActiveBodyparts(ATTACK) ||
      !!this.getActiveBodyparts(RANGED_ATTACK) ||
      !!this.getActiveBodyparts(HEAL)
    );
  };

  Creep.prototype.isInvader = function () {
    return this.owner.username === 'Invader';
  };

  Creep.prototype.isSourceKeeper = function () {
    return this.owner.username === 'Source Keeper';
  };

  Creep.prototype.isNpc = function () {
    return this.isInvader() || this.isSourceKeeper();
  };

  Creep.prototype.getEffectiveBodyparts = function (partType, action) {
    return getEffectiveBodyparts(this, partType, action);
  };

  Creep.prototype.getSpawnTime = function () {
    return this.body.length * CREEP_SPAWN_TIME;
  };

  Creep.prototype.isScout = function () {
    return this.body.length === 1 && this.getActiveBodyparts(MOVE) === 1;
  };

  Creep.prototype.getProcess = function () {
    return global.kernel.getProcess('lifetime-' + this.name) as
      | LifetimeProcess
      | undefined;
  };

  // -- Add a Creep.say() to each intent --
  const attack = Creep.prototype.attack;
  const build = Creep.prototype.build;
  const drop = Creep.prototype.drop;
  const harvest = Creep.prototype.harvest;
  const repair = Creep.prototype.repair;
  const transfer = Creep.prototype.transfer;
  const upgradeController = Creep.prototype.upgradeController;
  const withdraw = Creep.prototype.withdraw;

  Creep.prototype.attack = function (...args) {
    if (Memory._say) {
      this.say(
        '⚔️ ' + this.getEffectiveBodyparts(ATTACK, 'attack') * ATTACK_POWER
      );
    }
    return attack.call(this, ...args);
  };
  Creep.prototype.build = function (...args) {
    if (Memory._say) {
      this.say('🚧 ' + this.getActiveBodyparts(WORK) * BUILD_POWER);
    }
    return build.call(this, ...args);
  };
  Creep.prototype.drop = function (resourceType, amount) {
    if (Memory._say) {
      this.say('🗑️ ' + (amount || this.store.getUsedCapacity(resourceType)));
    }
    return drop.call(this, resourceType, amount);
  };
  Creep.prototype.harvest = function (target) {
    if (Memory._say) {
      this.say(
        '⛏️ ' +
          this.getEffectiveBodyparts(WORK, 'harvest') *
            (target instanceof Mineral
              ? HARVEST_MINERAL_POWER
              : target instanceof Deposit
              ? HARVEST_DEPOSIT_POWER
              : HARVEST_POWER)
      );
    }
    return harvest.call(this, target);
  };
  Creep.prototype.repair = function (...args) {
    if (Memory._say) {
      const partsUnboosted = this.getActiveBodyparts(WORK);
      const partsBoosted = this.getEffectiveBodyparts(WORK, 'repair');

      if (partsUnboosted === partsBoosted) {
        this.say('🔨 ' + partsUnboosted * REPAIR_POWER);
      } else {
        this.say(
          '🔨 ' + partsBoosted + ' (' + partsUnboosted * REPAIR_POWER + ')'
        );
      }
    }

    return repair.call(this, ...args);
  };
  Creep.prototype.transfer = function (target, resourceType, amount) {
    if (Memory._say) {
      this.say('📤'); // + (amount || this.store.getUsedCapacity(resourceType)));
    }
    return transfer.call(this, target, resourceType, amount);
  };
  Creep.prototype.upgradeController = function (...args) {
    if (Memory._say) {
      const partsUnboosted = this.getActiveBodyparts(WORK);
      const partsBoosted = this.getEffectiveBodyparts(
        WORK,
        'upgradeController'
      );

      if (partsUnboosted === partsBoosted) {
        this.say('🔋 ' + partsUnboosted);
      } else {
        this.say('🔋 ' + partsBoosted + ' (' + partsUnboosted + ')');
      }
    }

    return upgradeController.call(this, ...args);
  };
  Creep.prototype.withdraw = function (target, resourceType, amount) {
    if (Memory._say) {
      this.say('📥'); // + (amount || this.store.getFreeCapacity(resourceType)));
    }
    return withdraw.call(this, target, resourceType, amount);
  };
  Creep.prototype.sayBored = function () {
    if (Memory._say) {
      this.say('🚬');
    }
  };
})();
