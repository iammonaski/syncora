"use client";

import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useTheme } from "next-themes";
import { withCollaboration } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import type * as Y from "yjs";
import { pickUserColor } from "@/domain/colors";

interface CollabEditorProps {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  userId: string;
  userName: string;
  editable: boolean;
}

interface EditorContentProps {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  userId: string;
  userName: string;
  editable: boolean;
  theme: "light" | "dark";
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
      className="syncora-editor min-h-64"
      theme={theme}
    />
  );
}

export function CollabEditor({
  doc,
  provider,
  userId,
  userName,
  editable,
}: CollabEditorProps) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <EditorContent
      doc={doc}
      provider={provider}
      userId={userId}
      userName={userName}
      editable={editable}
      theme={theme}
    />
  );
}
