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

export function combineStores(
  ...hasStore: { store: StoreDefinition }[]
): Partial<StoreDefinition> {
  const combinedStore: Partial<StoreDefinition> = {};

  const stores = hasStore.map(has => has.store);

  for (const store of stores) {
    for (const resType in store) {
      if (store[resType as ResourceConstant]) {
        if (!combinedStore[resType as ResourceConstant]) {
          combinedStore[resType as ResourceConstant] = 0;
        }
        combinedStore[resType as ResourceConstant]! +=
          store[resType as ResourceConstant];
      }
    }
  }

  return combinedStore;
}
