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
})();
