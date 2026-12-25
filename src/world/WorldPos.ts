// Distances between tiles in different rooms. Room names such as "W24S27"
// are grid coordinates, so every tile has a place on one big map.
export class WorldPos {
  // Column and row of a room on the world grid, or nothing for a name that
  // is not a room name.
  static roomXY(room: string): { x: number; y: number } | undefined {
    const match = /^([WE])(\d+)([NS])(\d+)$/.exec(room);
    if (!match) return undefined;
    const h = Number(match[2]);
    const v = Number(match[4]);
    return { x: match[1] === "E" ? h : -h - 1, y: match[3] === "S" ? v : -v - 1 };
  }

  // The name of the room at a column and row of the world grid.
  static roomName(x: number, y: number): string {
    return `${x < 0 ? `W${-x - 1}` : `E${x}`}${y < 0 ? `N${-y - 1}` : `S${y}`}`;
  }

  // Rooms between two rooms as the crow flies, zone walls ignored.
  static roomsApart(a: string, b: string): number {
    const ra = WorldPos.roomXY(a);
    const rb = WorldPos.roomXY(b);
    if (!ra || !rb) return Infinity;
    return Math.max(Math.abs(ra.x - rb.x), Math.abs(ra.y - rb.y));
  }

  // Tiles between two positions as the crow flies (diagonal steps count as
  // one). Real paths are longer; callers add their own allowance.
  static range(a: { x: number; y: number; roomName: string }, b: { x: number; y: number; roomName: string }): number {
    const ra = WorldPos.roomXY(a.roomName);
    const rb = WorldPos.roomXY(b.roomName);
    if (!ra || !rb) return Infinity;
    return Math.max(Math.abs(ra.x * 50 + a.x - (rb.x * 50 + b.x)), Math.abs(ra.y * 50 + a.y - (rb.y * 50 + b.y)));
  }
}
