"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/client/auth";
import { useTRPC } from "@/client/trpc";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

interface BoardsClientProps {
  userName: string;
  userImage: string | null;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function BoardsClient({ userName, userImage }: BoardsClientProps) {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [boardName, setBoardName] = useState("");

  const boardsQuery = useQuery(trpc.boards.list.queryOptions());

  const createBoard = useMutation(
    trpc.boards.create.mutationOptions({
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({
          queryKey: trpc.boards.list.queryKey(),
        });
        setBoardName("");
        setDialogOpen(false);
        toast.success("Board created");
        router.push(`/boards/${created.id}`);
      },
      onError: () => {
        toast.error("Couldn't create that board. Try again");
      },
    })
  );

  async function handleSignOut() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  async function handleCopyInvite(inviteCode: string) {
    const url = `${window.location.origin}/join/${inviteCode}`;
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied");
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = boardName.trim();
    if (!trimmed) return;
    createBoard.mutate({ name: trimmed });
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-medium">My boards</h1>
          <p className="text-sm text-muted-foreground">
            Create a board or open one you joined
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger
              render={
                <Button className="h-10 rounded-full">
                  <Plus className="size-4" />
                  Create board
                </Button>
              }
            />
            <DialogContent className="rounded-2xl sm:max-w-md">
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Create board</DialogTitle>
                  <DialogDescription>
                    Give your project board a short, clear name
                  </DialogDescription>
                </DialogHeader>
                <Input
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                  placeholder="CS 401 capstone"
                  className="h-10 rounded-xl"
                  aria-label="Board name"
                  maxLength={80}
                  autoFocus
                />
                <DialogFooter>
                  <Button
                    type="submit"
                    disabled={createBoard.isPending || !boardName.trim()}
                    className="h-10 rounded-full"
                  >
                    {createBoard.isPending ? "Creating" : "Create board"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <div className="flex items-center gap-2">
            <Avatar className="size-9">
              {userImage && <AvatarImage src={userImage} alt={userName} />}
              <AvatarFallback>{getInitials(userName)}</AvatarFallback>
            </Avatar>
            <Button
              variant="outline"
              onClick={handleSignOut}
              className="h-10 rounded-full"
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>

      {boardsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : boardsQuery.data && boardsQuery.data.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {boardsQuery.data.map((board) => (
            <Card key={board.id} className="rounded-2xl">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="text-base font-medium">
                    {board.name}
                  </CardTitle>
                  <CardDescription className="font-mono text-xs">
                    /join/{board.inviteCode}
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="rounded-full">
                  {board.role}
                </Badge>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  onClick={() => handleCopyInvite(board.inviteCode)}
                  className="h-10 rounded-full"
                >
                  <Copy className="size-4" />
                  Copy invite link
                </Button>
                <Button
                  render={<Link href={`/boards/${board.id}`}>Open board</Link>}
                  nativeButton={false}
                  className="h-10 rounded-full"
                />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base font-medium">
              Create your first board
            </CardTitle>
            <CardDescription>
              Start a board and share the invite link with your group
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => setDialogOpen(true)}
              className="h-10 rounded-full"
            >
              <Plus className="size-4" />
              Create board
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
