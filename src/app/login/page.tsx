"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/client/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function LoginCard() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/boards";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setLoading(true);
    setError(null);
    const { error: signInError } = await authClient.signIn.social({
      provider: "google",
      callbackURL: nextPath,
    });

    if (signInError) {
      setError("Couldn't sign in right now. Try again");
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-sm rounded-2xl">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl font-medium">Syncora</CardTitle>
        <CardDescription className="text-sm">
          Collaborative task boards for student group projects
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="h-10 w-full rounded-full"
        >
          {loading ? "Signing in" : "Sign in with Google"}
        </Button>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={null}>
        <LoginCard />
      </Suspense>
    </main>
  );
}
