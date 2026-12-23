"use client";

import type { User } from "@blocknote/core";
import {
  type CommentData,
  DefaultThreadStoreAuth,
  ThreadStoreAuth,
} from "@blocknote/core/comments";
import { YjsThreadStore } from "@blocknote/core/yjs";
import type * as Y from "yjs";
import { pickUserColor } from "@/domain/colors";
import type { WorkspaceRoleValue } from "@/shared/schemas";

/** Denies every comment mutation; used for read-only viewers. */
export class ReadOnlyThreadStoreAuth extends ThreadStoreAuth {
  canCreateThread(): boolean {
    return false;
  }

  canAddComment(): boolean {
    return false;
  }

  canUpdateComment(): boolean {
    return false;
  }

  canDeleteComment(): boolean {
    return false;
  }

  canDeleteThread(): boolean {
    return false;
  }

  canResolveThread(): boolean {
    return false;
  }

  canUnresolveThread(): boolean {
    return false;
  }

  canAddReaction(): boolean {
    return false;
  }

  canDeleteReaction(): boolean {
    return false;
  }
}

/**
 * Editor/owner thread auth that limits each user to one reaction per comment
 * (they can still click their existing reaction badge to remove it).
 */
export class EditorThreadStoreAuth extends DefaultThreadStoreAuth {
  private readonly currentUserId: string;

  constructor(userId: string) {
    super(userId, "editor");
    this.currentUserId = userId;
  }

  override canAddReaction(comment: CommentData, emoji?: string): boolean {
    const hasReacted = comment.reactions.some((reaction) =>
      reaction.userIds.includes(this.currentUserId)
    );
    if (hasReacted) return false;
    return super.canAddReaction(comment, emoji);
  }
}

export function canCommentAs(role: WorkspaceRoleValue): boolean {
  return role !== "viewer";
}

/**
 * Create the Yjs-backed thread store for a page document. Threads live in the
 * page's Y.Map and sync/persist with the rest of the document. Viewers get a
 * read-only auth that rejects every mutation; the server also refuses their
 * Yjs updates because Hocuspocus marks viewer connections read-only.
 */
export function createCommentThreadStore(
  doc: Y.Doc,
  userId: string,
  role: WorkspaceRoleValue
): YjsThreadStore {
  const auth = canCommentAs(role)
    ? new EditorThreadStoreAuth(userId)
    : new ReadOnlyThreadStoreAuth();
  return new YjsThreadStore(userId, doc.getMap("threads"), auth);
}

export interface ResolvedMember {
  userId: string;
  name: string;
  image: string | null;
}

export type ResolveMembersFn = (input: {
  workspaceId: string;
  userIds: string[];
}) => Promise<ResolvedMember[]>;

const RESOLVE_BATCH_SIZE = 100;
const UNKNOWN_MEMBER_NAME = "Unknown member";

/**
 * Build a BlockNote comments user resolver backed by a tRPC member lookup.
 * Missing members (for example someone removed from the workspace) resolve to
 * a placeholder so comment cards never hang in a loading state.
 */
export function createCommentUserResolver(options: {
  workspaceId: string;
  resolveMembers: ResolveMembersFn;
}): (userIds: string[]) => Promise<User[]> {
  return async (userIds) => {
    const uniqueIds = [...new Set(userIds)];
    if (uniqueIds.length === 0) return [];

    const members: ResolvedMember[] = [];
    try {
      for (
        let index = 0;
        index < uniqueIds.length;
        index += RESOLVE_BATCH_SIZE
      ) {
        const batch = uniqueIds.slice(index, index + RESOLVE_BATCH_SIZE);
        const resolved = await options.resolveMembers({
          workspaceId: options.workspaceId,
          userIds: batch,
        });
        members.push(...resolved);
      }
    } catch (error) {
      console.error("[comments] failed to resolve comment users", {
        workspaceId: options.workspaceId,
        error,
      });
      return uniqueIds.map((id) => fallbackUser(id));
    }

    const byId = new Map(members.map((member) => [member.userId, member]));
    return uniqueIds.map((id) => {
      const member = byId.get(id);
      if (!member) return fallbackUser(id);
      return {
        id,
        username: member.name,
        avatarUrl: member.image ?? "",
        color: pickUserColor(id),
      };
    });
  };
}

function fallbackUser(id: string): User {
  return {
    id,
    username: UNKNOWN_MEMBER_NAME,
    avatarUrl: "",
    color: pickUserColor(id),
  };
}
