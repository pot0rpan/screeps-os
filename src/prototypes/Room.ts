import { cacheInTick } from 'utils/cache';

declare global {
  interface Room {
    findDroppedResources<T extends ResourceConstant>(
      resourceType?: T
    ): Resource<T>[];
    findConstructionSites(): ConstructionSite[];
  }
}

export default (() => {
  Room.prototype.findDroppedResources = function (resourceType) {
    return cacheInTick(
      this.name + '_findDroppedResources_' + resourceType,
      () =>
        this.find(
          FIND_DROPPED_RESOURCES,
          resourceType
            ? { filter: res => res.resourceType === resourceType }
            : undefined
        )
    );
  };

  Room.prototype.findConstructionSites = function () {
    return cacheInTick(this.name + '_findConstructionSites', () =>
      this.find(FIND_MY_CONSTRUCTION_SITES)
    );
  };
})();
