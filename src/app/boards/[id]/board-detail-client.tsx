"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Copy } from "lucide-react";
import { toast } from "sonner";
import { useBoardSync } from "@/client/use-board-sync";
import { useTRPC } from "@/client/trpc";
import { BoardTasks } from "@/components/board/board-tasks";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function BoardDetailClient({ boardId }: { boardId: string }) {
  const trpc = useTRPC();
  const boardQuery = useQuery(trpc.boards.get.queryOptions({ boardId }));

  if (boardQuery.isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4 sm:p-6">
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (boardQuery.isError || !boardQuery.data) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="w-full max-w-sm rounded-2xl">
          <CardHeader>
            <CardTitle className="text-xl font-medium">
              Board unavailable
            </CardTitle>
            <CardDescription>
              You don&apos;t have access to this board
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              render={<Link href="/boards">View my boards</Link>}
              nativeButton={false}
              className="h-10 rounded-full"
            />
          </CardContent>
        </Card>
      </main>
    );
  }

  const board = boardQuery.data;

  return <BoardDetailContent board={board} />;
}

interface BoardDetail {
  id: string;
  name: string;
  inviteCode: string;
  members: {
    userId: string;
    name: string;
    image: string | null;
    role: string;
  }[];
}

function BoardDetailContent({ board }: { board: BoardDetail }) {
  const sync = useBoardSync(board.id);

  async function handleCopyInvite(inviteCode: string) {
    const url = `${window.location.origin}/join/${inviteCode}`;
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied");
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <Link href="/boards">
                <ArrowLeft className="size-4" />
                Back
              </Link>
            }
            className="h-10 rounded-full"
          />
          <div>
            <h1 className="text-2xl font-medium">{board.name}</h1>
            <p className="font-mono text-xs text-muted-foreground">
              {board.id}
            </p>
          </div>
        </div>

        <Button
          onClick={() => handleCopyInvite(board.inviteCode)}
          className="h-10 rounded-full"
        >
          <Copy className="size-4" />
          Invite teammates
        </Button>
      </header>

      <BoardTasks boardId={board.id} members={board.members} sync={sync} />

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base font-medium">Members</CardTitle>
          <CardDescription>
            Share the invite link so teammates can join this board
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {board.members.map((member) => (
            <div
              key={member.userId}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <Avatar className="size-9">
                  {member.image && (
                    <AvatarImage src={member.image} alt={member.name} />
                  )}
                  <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium">{member.name}</span>
              </div>
              <Badge variant="secondary" className="rounded-full">
                {member.role}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
