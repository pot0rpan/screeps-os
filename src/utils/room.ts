export function isMyRoom(room: Room): boolean {
  return !!room.controller?.my;
}
