import { describe, expect, it, vi } from "vitest";
import {
  canCommentAs,
  createCommentThreadStore,
  createCommentUserResolver,
  ReadOnlyThreadStoreAuth,
} from "./comments";
import * as Y from "yjs";

describe("comment role permissions", () => {
  it("allows owners and editors to comment but not viewers", () => {
    expect(canCommentAs("owner")).toBe(true);
    expect(canCommentAs("editor")).toBe(true);
    expect(canCommentAs("viewer")).toBe(false);
  });

  it("denies every mutation for the read-only viewer auth", () => {
    const auth = new ReadOnlyThreadStoreAuth();
    expect(auth.canCreateThread()).toBe(false);
    expect(auth.canAddComment()).toBe(false);
    expect(auth.canUpdateComment()).toBe(false);
    expect(auth.canDeleteComment()).toBe(false);
    expect(auth.canDeleteThread()).toBe(false);
    expect(auth.canResolveThread()).toBe(false);
    expect(auth.canUnresolveThread()).toBe(false);
    expect(auth.canAddReaction()).toBe(false);
    expect(auth.canDeleteReaction()).toBe(false);
  });

  it("creates a read-only thread store for viewers that rejects writes", async () => {
    const doc = new Y.Doc();
    const store = createCommentThreadStore(doc, "viewer-1", "viewer");
    await expect(
      store.createThread({
        initialComment: {
          body: [
            {
              id: "b1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "nope", styles: {} }],
              children: [],
            },
          ],
        },
      })
    ).rejects.toThrow("Not authorized");
    doc.destroy();
  });

  it("prevents an editor from adding a second reaction to the same comment", async () => {
    const doc = new Y.Doc();
    const store = createCommentThreadStore(doc, "editor-1", "editor");
    const thread = await store.createThread({
      initialComment: {
        body: [
          {
            id: "b1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "nice", styles: {} }],
            children: [],
          },
        ],
      },
    });
    const commentId = thread.comments[0]!.id;

    await store.addReaction({ threadId: thread.id, commentId, emoji: "👍" });

    const commentAfterFirst = store.getThread(thread.id).comments[0]!;
    expect(store.auth.canAddReaction(commentAfterFirst)).toBe(false);
    expect(store.auth.canAddReaction(commentAfterFirst, "❤️")).toBe(false);
    expect(store.auth.canDeleteReaction(commentAfterFirst, "👍")).toBe(true);

    await expect(
      store.addReaction({ threadId: thread.id, commentId, emoji: "❤️" })
    ).rejects.toThrow("Not authorized");

    await store.deleteReaction({ threadId: thread.id, commentId, emoji: "👍" });
    const commentAfterDelete = store.getThread(thread.id).comments[0]!;
    expect(store.auth.canAddReaction(commentAfterDelete)).toBe(true);

    doc.destroy();
  });
});

describe("createCommentUserResolver", () => {
  it("maps resolved members and falls back for missing users", async () => {
    const resolveMembers = vi.fn(async () => [
      { userId: "user-1", name: "Alice", image: "https://example.test/a.png" },
    ]);
    const resolver = createCommentUserResolver({
      workspaceId: "ws-1",
      resolveMembers,
    });

    const users = await resolver(["user-1", "user-2", "user-1"]);
    expect(resolveMembers).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      userIds: ["user-1", "user-2"],
    });
    expect(users).toHaveLength(2);
    expect(users[0]).toMatchObject({
      id: "user-1",
      username: "Alice",
      avatarUrl: "https://example.test/a.png",
    });
    expect(users[1]).toMatchObject({
      id: "user-2",
      username: "Unknown member",
      avatarUrl: "",
    });
  });

  it("batches large user lists and logs lookup failures", async () => {
    const resolveMembers = vi.fn(async ({ userIds }: { userIds: string[] }) =>
      userIds.map((id) => ({ userId: id, name: id, image: null }))
    );
    const resolver = createCommentUserResolver({
      workspaceId: "ws-1",
      resolveMembers,
    });
    const ids = Array.from({ length: 150 }, (_, index) => `user-${index}`);
    const users = await resolver(ids);
    expect(resolveMembers).toHaveBeenCalledTimes(2);
    expect(users).toHaveLength(150);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failing = createCommentUserResolver({
        workspaceId: "ws-1",
        resolveMembers: async () => {
          throw new Error("network down");
        },
      });
      const fallback = await failing(["user-1"]);
      expect(fallback).toEqual([
        expect.objectContaining({ id: "user-1", username: "Unknown member" }),
      ]);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
