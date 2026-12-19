import type {
  AppliedBoardEvent,
  BoardJoinPayload,
  BoardJoinResult,
  BoardSyncPayload,
  EchoPayload,
  EchoReply,
  Op,
  OpResult,
  PresenceUser,
} from "./schemas";

export interface ClientToServerEvents {
  echo: (payload: EchoPayload, ack: (reply: EchoReply) => void) => void;
  "board:join": (
    payload: BoardJoinPayload,
    ack?: (result: BoardJoinResult) => void
  ) => void;
  "op:submit": (op: Op, ack: (result: OpResult) => void) => void;
}

export interface ServerToClientEvents {
  "board:sync": (payload: BoardSyncPayload) => void;
  "event:applied": (event: AppliedBoardEvent) => void;
  "presence:update": (payload: {
    boardId: string;
    users: PresenceUser[];
  }) => void;
}
