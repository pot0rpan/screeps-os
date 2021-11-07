declare global {
  interface StructureRampart {
    isWalkable(ignoreCreeps?: string[]): boolean;
  }
}

const isActive = OwnedStructure.prototype.isActive;

export default (() => {
  /**
   * Posted 24 February 2018 by @tigga
   * With some modifications to work with this memory structure
   */
  OwnedStructure.prototype.isActive = function () {
    if (
      Memory.POS.colonies[this.room.name] &&
      Memory.POS.colonies[this.room.name].rcls.length ==
        (this.room.controller?.level || 0)
    ) {
      return true;
    }

    return isActive.call(this);
  };

  StructureRampart.prototype.isWalkable = function (ignoreCreeps = []) {
    for (const creep of this.pos.lookFor(LOOK_CREEPS)) {
      if (!ignoreCreeps.includes(creep.name)) {
        return false;
      }
    }

    // Bail if any non-walkable structures are here
    if (
      this.pos
        .lookFor(LOOK_STRUCTURES)
        .find(
          struct =>
            struct.structureType !== STRUCTURE_RAMPART &&
            struct.structureType !== STRUCTURE_ROAD &&
            struct.structureType !== STRUCTURE_CONTAINER
        )
    ) {
      return false;
    }

    return true;
  };
})();
