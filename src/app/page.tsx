"use client";

import { useState, useSyncExternalStore } from "react";
import { getSocket } from "@/client/socket";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { EchoReply } from "@/shared/schemas";

function subscribeToSocketConnection(onStoreChange: () => void) {
  const socket = getSocket();
  socket.on("connect", onStoreChange);
  socket.on("disconnect", onStoreChange);

  return () => {
    socket.off("connect", onStoreChange);
    socket.off("disconnect", onStoreChange);
  };
}

function getSocketConnectedSnapshot() {
  return getSocket().connected;
}

function getSocketServerSnapshot() {
  return false;
}

export default function HomePage() {
  const connected = useSyncExternalStore(
    subscribeToSocketConnection,
    getSocketConnectedSnapshot,
    getSocketServerSnapshot
  );
  const [message, setMessage] = useState("Hello Syncora");
  const [reply, setReply] = useState<EchoReply | null>(null);
  const [sending, setSending] = useState(false);

  function handleSendEcho(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !connected) return;

    setSending(true);
    const socket = getSocket();
    socket.emit("echo", { message: trimmed }, (response) => {
      setReply(response);
      setSending(false);
    });
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-md rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="text-xl font-medium">Syncora</CardTitle>
            <CardDescription className="text-sm">
              Realtime socket check
            </CardDescription>
          </div>
          <Badge
            variant="secondary"
            className={
              connected
                ? "rounded-full bg-status-done/12 text-status-done"
                : "rounded-full bg-conflict/12 text-conflict"
            }
          >
            {connected ? "Connected" : "Disconnected"}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSendEcho} className="flex gap-2">
            <Input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type a message"
              className="rounded-xl"
              aria-label="Echo message"
            />
            <Button
              type="submit"
              disabled={!connected || sending || !message.trim()}
              className="rounded-full"
            >
              Send echo
            </Button>
          </form>

          {reply && (
            <div className="rounded-xl border border-border bg-muted/50 p-3 text-sm">
              <p className="font-medium">
                {reply.ok ? reply.message : "Couldn't echo that message"}
              </p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                {reply.timestamp}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
