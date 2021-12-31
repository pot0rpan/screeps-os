type HasHits = { hits: number; hitsMax: number };

type StructureWithHits = HasHits & {
  structureType: StructureConstant;
};

export function isDamaged(struct: HasHits): boolean {
  if (!struct.hits) return false;
  return struct.hits < struct.hitsMax;
}

export function shouldRepair(struct: StructureWithHits): boolean {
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
