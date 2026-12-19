"use client";

import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";

const DOCUMENT_NAME = "m0-test-page";

function applyTextToYText(ytext: Y.Text, nextValue: string): void {
  const current = ytext.toString();
  if (current === nextValue) return;

  let prefix = 0;
  const maxPrefix = Math.min(current.length, nextValue.length);
  while (prefix < maxPrefix && current[prefix] === nextValue[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = Math.min(
    current.length - prefix,
    nextValue.length - prefix
  );
  while (
    suffix < maxSuffix &&
    current[current.length - 1 - suffix] ===
      nextValue[nextValue.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const deleteLength = current.length - prefix - suffix;
  const inserted = nextValue.slice(prefix, nextValue.length - suffix);

  if (deleteLength > 0) {
    ytext.delete(prefix, deleteLength);
  }
  if (inserted.length > 0) {
    ytext.insert(prefix, inserted);
  }
}

export default function CollabTestPage() {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState("connecting");

  useEffect(() => {
    const doc = new Y.Doc();
    const ytext = doc.getText("text");
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const provider = new HocuspocusProvider({
      url: `${protocol}//${window.location.host}/collab`,
      name: DOCUMENT_NAME,
      document: doc,
    });

    provider.on("status", ({ status: nextStatus }: { status: string }) => {
      setStatus(nextStatus);
    });
    provider.on("synced", () => setStatus("synced"));

    const textarea = textareaRef.current;
    if (textarea) {
      textarea.value = ytext.toString();
    }

    const observer = () => {
      if (!textarea) return;
      const nextValue = ytext.toString();
      if (textarea.value !== nextValue) {
        textarea.value = nextValue;
      }
    };
    ytext.observe(observer);

    const onInput = () => {
      if (!textarea) return;
      applyTextToYText(ytext, textarea.value);
    };
    textarea?.addEventListener("input", onInput);

    return () => {
      textarea?.removeEventListener("input", onInput);
      ytext.unobserve(observer);
      provider.destroy();
      doc.destroy();
    };
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-medium">Collaboration test</h1>
        <p className="text-sm text-muted-foreground">
          Open this page in two tabs and type in either one.
        </p>
        <p
          className="font-mono text-xs text-muted-foreground"
          data-testid="status"
        >
          {status}
        </p>
      </div>
      <textarea
        ref={textareaRef}
        aria-label="Shared test text"
        className="min-h-64 w-full rounded-xl border border-border bg-background p-3 font-mono text-sm"
        placeholder="Type here..."
      />
    </main>
  );
}
