export function getStoreResources(store: StoreDefinition): ResourceConstant[] {
  return Object.keys(store) as ResourceConstant[];
}

export function getAnyStoreResource(
  store: StoreDefinition
): ResourceConstant | undefined {
  for (const resType in store) {
    return resType as ResourceConstant;
  }

  return;
}

export function hasStoreResource(
  store: StoreDefinition,
  resourceType: ResourceConstant
): boolean {
  return resourceType in store;
}
