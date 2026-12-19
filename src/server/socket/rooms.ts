/** Socket.IO room name for a board. */
export function boardRoom(boardId: string): string {
  return `board:${boardId}`;
}
