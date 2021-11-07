import { config } from 'config';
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
})();
