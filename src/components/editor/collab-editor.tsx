"use client";

import { useEffect, useState } from "react";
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

  // Create the provider inside the effect so React Strict Mode's
  // setup -> cleanup -> setup cycle leaves one live connection.
  useEffect(() => {
    const provider = new HocuspocusProvider({
      url: collabWebSocketUrl(),
      name: pageDocumentName(pageId),
      document: doc,
    });

    return () => {
      provider.destroy();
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
      theme="light"
    />
  );
}
