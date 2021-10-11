export function isMyRoom(room: Room): boolean {
  return !!room.controller?.my;
}

export function isSim(): boolean {
  return !!Game.rooms.sim;
}
