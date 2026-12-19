"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTRPC } from "@/client/trpc";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function JoinBoardClient({ code }: { code: string }) {
  const router = useRouter();
  const trpc = useTRPC();
  const joinedRef = useRef(false);

  const joinMutation = useMutation(
    trpc.invites.join.mutationOptions({
      onSuccess: (result) => {
        router.replace(`/boards/${result.boardId}`);
      },
    })
  );

  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;
    joinMutation.mutate({ inviteCode: code });
  }, [code, joinMutation]);

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm rounded-2xl">
        <CardHeader>
          <CardTitle className="text-xl font-medium">
            {joinMutation.isError ? "Invalid invite link" : "Joining board"}
          </CardTitle>
          <CardDescription>
            {joinMutation.isError
              ? "That invite link is invalid or no longer exists"
              : "Adding you to the board"}
          </CardDescription>
        </CardHeader>
        {joinMutation.isError && (
          <CardContent>
            <Button
              render={<Link href="/boards">View my boards</Link>}
              nativeButton={false}
              className="h-10 rounded-full"
            />
          </CardContent>
        )}
      </Card>
    </main>
  );
}
