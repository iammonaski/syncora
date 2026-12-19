"use client";

import { useCallback, useEffect, useState } from "react";
import {
  activeTasks,
  applyBoardSync,
  applyRemoteEvent,
  applyTaskResult,
  createBoardSyncState,
  type BoardSyncState,
} from "@/client/board-sync";
import { getSocket } from "@/client/socket";
import type {
  AppliedBoardEvent,
  BoardJoinResult,
  BoardSyncPayload,
  Op,
  OpResult,
  Task,
} from "@/shared/schemas";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface BoardSyncApi {
  tasks: Task[];
  lastSeq: number | null;
  synced: boolean;
  status: ConnectionStatus;
  joinError: string | null;
  submitOp: (op: Op) => Promise<OpResult>;
}

interface StoredState {
  boardId: string;
  data: BoardSyncState;
}

interface StoredJoinError {
  boardId: string;
  reason: string;
}

/**
 * Connect the shared Socket.IO client to `boardId`: join the room, apply
 * `board:sync` catch-up and `event:applied` broadcasts, and request catch-up
 * again whenever a seq gap is detected.
 */
export function useBoardSync(boardId: string): BoardSyncApi {
  const [stored, setStored] = useState<StoredState>(() => ({
    boardId,
    data: createBoardSyncState(),
  }));
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    getSocket().connected ? "connected" : "connecting"
  );
  const [joinError, setJoinError] = useState<StoredJoinError | null>(null);

  const state =
    stored.boardId === boardId ? stored.data : createBoardSyncState();

  useEffect(() => {
    const socket = getSocket();
    let active = true;
    let latest = createBoardSyncState();

    const commit = (next: BoardSyncState) => {
      if (next === latest) {
        return;
      }
      latest = next;
      setStored({ boardId, data: next });
    };

    const requestJoin = () => {
      socket.emit(
        "board:join",
        { boardId, lastSeq: latest.lastSeq ?? 0 },
        (result: BoardJoinResult) => {
          if (!active) {
            return;
          }
          setJoinError(result.ok ? null : { boardId, reason: result.reason });
        }
      );
    };

    const handleConnect = () => {
      if (!active) return;
      setStatus("connected");
      setJoinError(null);
      requestJoin();
    };

    const handleDisconnect = () => {
      if (!active) return;
      setStatus("disconnected");
    };

    const handleConnectError = () => {
      if (!active) return;
      setStatus("disconnected");
    };

    const handleSync = (payload: BoardSyncPayload) => {
      if (!active || payload.boardId !== boardId) return;
      commit(applyBoardSync(latest, payload));
    };

    const handleEvent = (event: AppliedBoardEvent) => {
      if (!active || event.boardId !== boardId) return;
      const next = applyRemoteEvent(latest, event);
      commit(next);
      if (next.needsCatchUp) {
        requestJoin();
      }
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("board:sync", handleSync);
    socket.on("event:applied", handleEvent);

    if (socket.connected) {
      requestJoin();
    } else {
      socket.connect();
    }

    return () => {
      active = false;
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("board:sync", handleSync);
      socket.off("event:applied", handleEvent);
    };
  }, [boardId]);

  const submitOp = useCallback(
    (op: Op): Promise<OpResult> => {
      const socket = getSocket();
      return new Promise((resolve) => {
        socket.emit("op:submit", op, (result) => {
          if (
            result.status === "applied" ||
            result.status === "duplicate" ||
            result.status === "conflict"
          ) {
            setStored((prev) => {
              const base =
                prev.boardId === boardId ? prev.data : createBoardSyncState();
              return {
                boardId,
                data: applyTaskResult(base, result.task),
              };
            });
          }
          resolve(result);
        });
      });
    },
    [boardId]
  );

  return {
    tasks: activeTasks(state),
    lastSeq: state.lastSeq,
    synced: state.lastSeq !== null,
    status,
    joinError: joinError?.boardId === boardId ? joinError.reason : null,
    submitOp,
  };
}
