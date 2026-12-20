"use client";

import { useEffect, useState } from "react";
import { withCollaboration } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import { createPageConnection, type CollabConnection } from "@/client/collab";
import { pickUserColor } from "@/domain/colors";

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
  const [connection] = useState<CollabConnection>(() =>
    createPageConnection(pageId)
  );

  useEffect(() => {
    return () => connection.destroy();
  }, [connection]);

  const editor = useCreateBlockNote(
    withCollaboration({
      collaboration: {
        fragment: connection.doc.getXmlFragment("document-store"),
        user: {
          id: userId,
          name: userName,
          color: pickUserColor(userId),
        },
        provider: {
          awareness: connection.provider.awareness ?? undefined,
        },
      },
    }),
    [connection, userId, userName]
  );

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      className="min-h-64"
      theme="light"
    />
  );
}
