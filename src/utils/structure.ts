export function isDamaged(struct: Structure): boolean {
  if (!struct.hits) return false;
  return struct.hits < struct.hitsMax;
}

export function shouldRepair(struct: Structure): boolean {
  if (!isDamaged(struct)) {
    return false;
  }

  if (
    (struct.structureType === STRUCTURE_ROAD ||
      struct.structureType === STRUCTURE_CONTAINER) &&
    struct.hits >= struct.hitsMax * 0.5
  ) {
    return false;
  }

  if (struct.hits >= struct.hitsMax * 0.8) {
    return false;
  }

  return true;
}
