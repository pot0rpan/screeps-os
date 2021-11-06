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
})();
