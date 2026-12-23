"use client";

import { useEffect, useMemo } from "react";
import type { BlockNoteEditor } from "@blocknote/core";
import { filterSuggestionItems } from "@blocknote/core";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useTheme } from "next-themes";
import { withCollaboration } from "@blocknote/core/yjs";
import { CommentsExtension } from "@blocknote/core/comments";
import {
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/shadcn/style.css";
import type * as Y from "yjs";
import {
  canCommentAs,
  createCommentThreadStore,
  createCommentUserResolver,
} from "@/client/comments";
import { useTRPCClient } from "@/client/trpc";
import { pickUserColor } from "@/domain/colors";
import type { WorkspaceRoleValue } from "@/shared/schemas";
import {
  EditorSlashMenu,
  prepareSlashMenuItems,
} from "@/components/editor/slash-menu";

interface CollabEditorProps {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  userId: string;
  userName: string;
  workspaceId: string;
  role: WorkspaceRoleValue;
  editable: boolean;
  onEditorReady?: (editor: BlockNoteEditor | null) => void;
}

interface EditorContentProps {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  userId: string;
  userName: string;
  workspaceId: string;
  role: WorkspaceRoleValue;
  editable: boolean;
  theme: "light" | "dark";
  onEditorReady?: (editor: BlockNoteEditor | null) => void;
}

function EditorContent({
  doc,
  provider,
  userId,
  userName,
  workspaceId,
  role,
  editable,
  theme,
  onEditorReady,
}: EditorContentProps) {
  const trpcClient = useTRPCClient();
  const canComment = canCommentAs(role);
  const threadStore = useMemo(
    () => createCommentThreadStore(doc, userId, role),
    [doc, userId, role]
  );
  const resolveUsers = useMemo(
    () =>
      createCommentUserResolver({
        workspaceId,
        resolveMembers: (input) =>
          trpcClient.workspaces.resolveMembers.query(input),
      }),
    [trpcClient, workspaceId]
  );

  const editor = useCreateBlockNote(
    withCollaboration({
      placeholders: {
        default: "Write something, or type '/' for commands…",
        heading: "Heading",
        bulletListItem: "List",
        numberedListItem: "List",
        checkListItem: "To-do",
        emptyDocument: "Write something, or type '/' for commands…",
      },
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
      extensions: [
        CommentsExtension({
          threadStore,
          resolveUsers,
        }),
      ],
    }),
    [doc, provider, userId, userName, threadStore, resolveUsers]
  );

  useEffect(() => {
    onEditorReady?.(editor);
    return () => {
      onEditorReady?.(null);
    };
  }, [editor, onEditorReady]);

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      comments={canComment}
      formattingToolbar={canComment}
      slashMenu={false}
      className="syncora-editor min-h-[40vh]"
      theme={theme}
    >
      <SuggestionMenuController
        triggerCharacter="/"
        shouldOpen={(tr) =>
          !tr.selection.$from.parent.type.isInGroup("tableContent")
        }
        suggestionMenuComponent={EditorSlashMenu}
        getItems={async (query) =>
          filterSuggestionItems(
            prepareSlashMenuItems(getDefaultReactSlashMenuItems(editor)),
            query
          )
        }
      />
    </BlockNoteView>
  );
}

export function CollabEditor({
  doc,
  provider,
  userId,
  userName,
  workspaceId,
  role,
  editable,
  onEditorReady,
}: CollabEditorProps) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <EditorContent
      doc={doc}
      provider={provider}
      userId={userId}
      userName={userName}
      workspaceId={workspaceId}
      role={role}
      editable={editable}
      theme={theme}
      onEditorReady={onEditorReady}
    />
  );
}
