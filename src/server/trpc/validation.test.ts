import { describe, expect, it } from "vitest";
import {
  changeMemberRoleSchema,
  createPageSchema,
  createWorkspaceSchema,
  getWorkspaceSchema,
  joinWorkspaceSchema,
  pageTitleSchema,
  regenerateInviteSchema,
  removeMemberSchema,
  renamePageSchema,
  resolveMembersSchema,
  workspacePresenceSchema,
  workspaceRoleSchema,
} from "@/shared/schemas";

const pageId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";

describe("workspace name validation", () => {
  it("rejects empty, whitespace-only and overly long names", () => {
    expect(createWorkspaceSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: "   " }).success).toBe(
      false
    );
    expect(
      createWorkspaceSchema.safeParse({ name: "x".repeat(81) }).success
    ).toBe(false);
    expect(
      createWorkspaceSchema.safeParse({ name: "x".repeat(80) }).success
    ).toBe(true);
  });

  it("trims surrounding whitespace", () => {
    const parsed = createWorkspaceSchema.parse({ name: "  Team Space  " });
    expect(parsed.name).toBe("Team Space");
  });
});

describe("invite code and workspace id validation", () => {
  it("rejects empty and whitespace-only invite codes and trims input", () => {
    expect(joinWorkspaceSchema.safeParse({ inviteCode: "" }).success).toBe(
      false
    );
    expect(joinWorkspaceSchema.safeParse({ inviteCode: "   " }).success).toBe(
      false
    );
    expect(joinWorkspaceSchema.parse({ inviteCode: "  abc123  " })).toEqual({
      inviteCode: "abc123",
    });
  });

  it("requires uuid workspace ids", () => {
    expect(getWorkspaceSchema.safeParse({ workspaceId }).success).toBe(true);
    expect(
      getWorkspaceSchema.safeParse({ workspaceId: "not-a-uuid" }).success
    ).toBe(false);
    expect(
      regenerateInviteSchema.safeParse({ workspaceId: "not-a-uuid" }).success
    ).toBe(false);
    expect(regenerateInviteSchema.safeParse({ workspaceId }).success).toBe(
      true
    );
  });
});

describe("role schemas", () => {
  it("only accepts owner, editor and viewer", () => {
    for (const role of ["owner", "editor", "viewer"]) {
      expect(workspaceRoleSchema.safeParse(role).success).toBe(true);
    }
    for (const role of ["admin", "OWNER", "", "member"]) {
      expect(workspaceRoleSchema.safeParse(role).success).toBe(false);
    }
  });

  it("validates changeMemberRole inputs", () => {
    expect(
      changeMemberRoleSchema.safeParse({
        workspaceId,
        userId: "user-1",
        role: "editor",
      }).success
    ).toBe(true);
    expect(
      changeMemberRoleSchema.safeParse({
        workspaceId,
        userId: "user-1",
        role: "admin",
      }).success
    ).toBe(false);
    expect(
      changeMemberRoleSchema.safeParse({
        workspaceId,
        userId: "",
        role: "editor",
      }).success
    ).toBe(false);
    expect(
      changeMemberRoleSchema.safeParse({
        workspaceId: "bad-id",
        userId: "user-1",
        role: "editor",
      }).success
    ).toBe(false);
  });

  it("validates removeMember inputs", () => {
    expect(
      removeMemberSchema.safeParse({ workspaceId, userId: "user-1" }).success
    ).toBe(true);
    expect(
      removeMemberSchema.safeParse({ workspaceId, userId: "" }).success
    ).toBe(false);
    expect(
      removeMemberSchema.safeParse({ workspaceId: "bad-id", userId: "user-1" })
        .success
    ).toBe(false);
  });
});

describe("page title validation", () => {
  it("rejects empty and whitespace-only titles", () => {
    expect(pageTitleSchema.safeParse("").success).toBe(false);
    expect(pageTitleSchema.safeParse("   ").success).toBe(false);
    expect(pageTitleSchema.safeParse("Hello").success).toBe(true);
  });

  it("rejects whitespace titles on rename", () => {
    expect(renamePageSchema.safeParse({ pageId, title: "   " }).success).toBe(
      false
    );
    expect(
      renamePageSchema.safeParse({ pageId, title: "Renamed" }).success
    ).toBe(true);
  });

  it("defaults an omitted create title but rejects an empty one", () => {
    expect(createPageSchema.safeParse({ workspaceId, title: "" }).success).toBe(
      false
    );
    expect(
      createPageSchema.safeParse({ workspaceId, title: "  " }).success
    ).toBe(false);
    const parsed = createPageSchema.parse({ workspaceId });
    expect(parsed.title).toBe("Untitled");
  });
});

describe("workspace presence awareness validation", () => {
  const valid = {
    userId: "user-1",
    name: "Alice",
    color: "#4F46E5",
    pageId,
  };

  it("accepts a valid presence state on a page or home", () => {
    expect(workspacePresenceSchema.safeParse(valid).success).toBe(true);
    expect(
      workspacePresenceSchema.safeParse({ ...valid, pageId: null }).success
    ).toBe(true);
  });

  it("rejects malformed user, colour or page ids", () => {
    expect(
      workspacePresenceSchema.safeParse({ ...valid, userId: "" }).success
    ).toBe(false);
    expect(
      workspacePresenceSchema.safeParse({ ...valid, name: "   " }).success
    ).toBe(false);
    expect(
      workspacePresenceSchema.safeParse({ ...valid, color: "#000000" }).success
    ).toBe(false);
    expect(
      workspacePresenceSchema.safeParse({ ...valid, color: "red" }).success
    ).toBe(false);
    expect(
      workspacePresenceSchema.safeParse({ ...valid, pageId: "not-a-uuid" })
        .success
    ).toBe(false);
  });

  it("trims the cosmetic name", () => {
    const parsed = workspacePresenceSchema.parse({
      ...valid,
      name: "  Alice ",
    });
    expect(parsed.name).toBe("Alice");
  });
});

describe("resolveMembers validation", () => {
  it("accepts a workspace id and a bounded list of user ids", () => {
    const parsed = resolveMembersSchema.parse({
      workspaceId,
      userIds: [" user-1 ", "user-2"],
    });
    expect(parsed).toEqual({
      workspaceId,
      userIds: ["user-1", "user-2"],
    });
  });

  it("rejects empty lists, blank ids, oversized lists and bad workspace ids", () => {
    expect(
      resolveMembersSchema.safeParse({ workspaceId, userIds: [] }).success
    ).toBe(false);
    expect(
      resolveMembersSchema.safeParse({ workspaceId, userIds: ["  "] }).success
    ).toBe(false);
    expect(
      resolveMembersSchema.safeParse({
        workspaceId,
        userIds: Array.from({ length: 101 }, (_, index) => `user-${index}`),
      }).success
    ).toBe(false);
    expect(
      resolveMembersSchema.safeParse({
        workspaceId: "bad-id",
        userIds: ["user-1"],
      }).success
    ).toBe(false);
  });
});
