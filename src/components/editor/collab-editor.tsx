"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { withCollaboration } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import * as Y from "yjs";
import { createCollabProvider } from "@/client/collab";
import { pickUserColor } from "@/domain/colors";
import { pageDocumentName } from "@/shared/documents";

interface CollabEditorProps {
  pageId: string;
  userId: string;
  userName: string;
  editable: boolean;
  onAccessChanged?: () => void;
}

interface EditorContentProps {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  userId: string;
  userName: string;
  editable: boolean;
  theme: "light" | "dark";
}

interface ActiveConnection {
  id: number;
  provider: HocuspocusProvider;
}

function EditorContent({
  doc,
  provider,
  userId,
  userName,
  editable,
  theme,
}: EditorContentProps) {
  const editor = useCreateBlockNote(
    withCollaboration({
      collaboration: {
        fragment: doc.getXmlFragment("document-store"),
        user: {
          id: userId,
          name: userName,
          color: pickUserColor(userId),
        },
        // BlockNote's YCursorExtension reads provider.awareness to publish the
        // local user state and render remote cursors.
        provider: {
          awareness: provider.awareness ?? undefined,
        },
      },
    }),
    [doc, provider, userId, userName]
  );

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      className="min-h-64"
      theme={theme}
    />
  );
}

export function CollabEditor({
  pageId,
  userId,
  userName,
  editable,
  onAccessChanged,
}: CollabEditorProps) {
  const [doc] = useState(() => new Y.Doc());
  const [connection, setConnection] = useState<ActiveConnection | null>(null);
  const nextConnectionId = useRef(0);
  const destroyDocTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAccessChangedRef = useRef(onAccessChanged);
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  useEffect(() => {
    onAccessChangedRef.current = onAccessChanged;
  }, [onAccessChanged]);

  // Create the provider inside the effect so React Strict Mode's
  // setup -> cleanup -> setup cycle leaves one live connection. The editor is
  // mounted only once a provider exists so withCollaboration can bind its
  // awareness instance.
  useEffect(() => {
    if (destroyDocTimer.current !== null) {
      clearTimeout(destroyDocTimer.current);
      destroyDocTimer.current = null;
    }

    const provider = createCollabProvider(pageDocumentName(pageId), doc);
    const onAuthenticated = () => {
      onAccessChangedRef.current?.();
    };
    provider.on("authenticated", onAuthenticated);
    nextConnectionId.current += 1;
    setConnection({ id: nextConnectionId.current, provider });

    return () => {
      provider.off("authenticated", onAuthenticated);
      provider.destroy();
      // Defer destroying the shared Y.Doc so Strict Mode's immediate
      // cleanup -> setup cycle can cancel it; on a real unmount it runs.
      destroyDocTimer.current = setTimeout(() => {
        destroyDocTimer.current = null;
        doc.destroy();
      }, 0);
    };
  }, [doc, pageId]);

  if (!connection) {
    return null;
  }

  return (
    <EditorContent
      key={connection.id}
      doc={doc}
      provider={connection.provider}
      userId={userId}
      userName={userName}
      editable={editable}
      theme={theme}
    />
  );
}
