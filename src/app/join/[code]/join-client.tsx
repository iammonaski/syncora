"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { isTRPCClientError } from "@trpc/client";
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

function isInvalidInviteError(error: unknown): boolean {
  if (!isTRPCClientError(error)) return false;
  const code = error.data?.code;
  return code === "NOT_FOUND" || code === "BAD_REQUEST";
}

function isUnauthorizedError(error: unknown): boolean {
  if (!isTRPCClientError(error)) return false;
  return error.data?.code === "UNAUTHORIZED";
}

export function JoinWorkspaceClient({ code }: { code: string }) {
  const router = useRouter();
  const trpc = useTRPC();
  const joinedRef = useRef(false);

  const joinMutation = useMutation(
    trpc.workspaces.join.mutationOptions({
      onSuccess: (result) => {
        router.replace(`/w/${result.workspaceId}`);
      },
    })
  );

  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;
    joinMutation.mutate({ inviteCode: code });
  }, [code, joinMutation]);

  const error = joinMutation.error;
  const hasError = error != null;
  const invalidInvite = hasError && isInvalidInviteError(error);
  const unauthorized = hasError && isUnauthorizedError(error);

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm rounded-2xl">
        <CardHeader>
          <CardTitle className="text-xl font-medium">
            {!hasError
              ? "Joining workspace"
              : unauthorized
                ? "Sign in again"
                : invalidInvite
                  ? "Invalid invite link"
                  : "Couldn't join workspace"}
          </CardTitle>
          <CardDescription>
            {!hasError
              ? "Adding you to the workspace"
              : unauthorized
                ? "Your session has ended. Sign in to join this workspace"
                : invalidInvite
                  ? "That invite link is invalid or no longer exists"
                  : "Check your connection and try again"}
          </CardDescription>
        </CardHeader>
        {hasError && (
          <CardContent className="flex flex-wrap gap-2">
            {unauthorized ? (
              <Button
                render={
                  <Link
                    href={`/login?next=${encodeURIComponent(`/join/${code}`)}`}
                  >
                    Sign in
                  </Link>
                }
                nativeButton={false}
                className="h-10 rounded-full"
              />
            ) : invalidInvite ? (
              <Button
                render={<Link href="/workspaces">View my workspaces</Link>}
                nativeButton={false}
                className="h-10 rounded-full"
              />
            ) : (
              <>
                <Button
                  onClick={() => joinMutation.mutate({ inviteCode: code })}
                  disabled={joinMutation.isPending}
                  className="h-10 rounded-full"
                >
                  Try again
                </Button>
                <Button
                  variant="outline"
                  render={<Link href="/workspaces">View my workspaces</Link>}
                  nativeButton={false}
                  className="h-10 rounded-full"
                />
              </>
            )}
          </CardContent>
        )}
      </Card>
    </main>
  );
}
