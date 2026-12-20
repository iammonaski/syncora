"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { withCollaboration } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import * as Y from "yjs";
import { collabWebSocketUrl } from "@/client/collab";
import { pickUserColor } from "@/domain/colors";
import { pageDocumentName } from "@/shared/documents";

interface CollabEditorProps {
  pageId: string;
  userId: string;
  userName: string;
  editable: boolean;
}

export function CollabEditor({
  pageId,
  userId,
  userName,
  editable,
}: CollabEditorProps) {
  const [doc] = useState(() => new Y.Doc());
  const destroyDocTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  // Create the provider inside the effect so React Strict Mode's
  // setup -> cleanup -> setup cycle leaves one live connection.
  useEffect(() => {
    if (destroyDocTimer.current !== null) {
      clearTimeout(destroyDocTimer.current);
      destroyDocTimer.current = null;
    }

    const provider = new HocuspocusProvider({
      url: collabWebSocketUrl(),
      name: pageDocumentName(pageId),
      document: doc,
    });

    return () => {
      provider.destroy();
      // Defer destroying the shared Y.Doc so Strict Mode's immediate
      // cleanup -> setup cycle can cancel it; on a real unmount it runs.
      destroyDocTimer.current = setTimeout(() => {
        destroyDocTimer.current = null;
        doc.destroy();
      }, 0);
    };
  }, [doc, pageId]);

  const editor = useCreateBlockNote(
    withCollaboration({
      collaboration: {
        fragment: doc.getXmlFragment("document-store"),
        user: {
          id: userId,
          name: userName,
          color: pickUserColor(userId),
        },
      },
    }),
    [doc, userId, userName]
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
