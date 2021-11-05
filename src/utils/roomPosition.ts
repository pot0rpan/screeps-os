export function normalizePos(
  target: RoomPosition | _HasRoomPosition
): RoomPosition {
  if (target instanceof RoomPosition) return target;
  return target.pos;
}
