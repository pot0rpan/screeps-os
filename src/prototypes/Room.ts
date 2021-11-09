import { cacheInTick } from 'utils/cache';

declare global {
  interface Room {
    findDroppedResources<T extends ResourceConstant>(
      resourceType?: T
    ): Resource<T>[];
    findConstructionSites(): ConstructionSite[];
    findHostiles(): Creep[];
    findDangerousHostiles(): Creep[];
    findViolentHostiles(): Creep[];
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

  Room.prototype.findHostiles = function () {
    return cacheInTick(this.name + '_findHostiles', () =>
      this.find(FIND_HOSTILE_CREEPS, {
        filter: creep => creep.isHostileOwned() && creep.body.length > 1, // Filter out scouts
      })
    );
  };

  Room.prototype.findDangerousHostiles = function () {
    return cacheInTick(this.name + '_findDangerousHostiles', () =>
      this.findHostiles().filter(creep => creep.isDangerous())
    );
  };

  Room.prototype.findViolentHostiles = function () {
    return cacheInTick(this.name + '_findViolentHostiles', () =>
      this.findHostiles().filter(creep => creep.isViolent())
    );
  };
})();
