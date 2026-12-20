import { describe, expect, it } from "vitest";
import {
  groupPresenceByPage,
  initialsForName,
  presenceForPage,
  type PresenceUser,
} from "./presence";

const alice: PresenceUser = {
  userId: "user-alice",
  name: "Alice",
  color: "#4F46E5",
  pageId: "page-1",
};
const bob: PresenceUser = {
  userId: "user-bob",
  name: "Bob",
  color: "#0EA5E9",
  pageId: "page-1",
};
const carol: PresenceUser = {
  userId: "user-carol",
  name: "Carol",
  color: "#14B8A6",
  pageId: "page-2",
};

describe("presenceForPage", () => {
  it("returns only users on the given page", () => {
    expect(presenceForPage([alice, bob, carol], "page-1")).toEqual([
      alice,
      bob,
    ]);
  });

  it("dedupes the same user across multiple tabs", () => {
    const secondTab: PresenceUser = { ...alice, color: "#84CC16" };
    expect(presenceForPage([alice, secondTab], "page-1")).toEqual([alice]);
  });

  it("can exclude the current user", () => {
    expect(
      presenceForPage([alice, bob], "page-1", { excludeUserId: "user-alice" })
    ).toEqual([bob]);
  });

  it("ignores users who are not on a page", () => {
    expect(presenceForPage([{ ...alice, pageId: null }], "page-1")).toEqual([]);
  });

  it("sorts users deterministically by name", () => {
    const zoe: PresenceUser = { ...bob, userId: "user-zoe", name: "Zoe" };
    expect(presenceForPage([zoe, bob, alice], "page-1")).toEqual([
      alice,
      bob,
      zoe,
    ]);
  });
});

describe("groupPresenceByPage", () => {
  it("groups and dedupes users per page", () => {
    const secondTab: PresenceUser = { ...alice, color: "#84CC16" };
    const grouped = groupPresenceByPage([alice, secondTab, bob, carol]);

    expect(grouped.get("page-1")).toEqual([alice, bob]);
    expect(grouped.get("page-2")).toEqual([carol]);
  });

  it("skips entries without a page", () => {
    const grouped = groupPresenceByPage([{ ...alice, pageId: null }]);
    expect(grouped.size).toBe(0);
  });

  it("excludes the current user when asked", () => {
    const grouped = groupPresenceByPage([alice, bob], {
      excludeUserId: "user-alice",
    });
    expect(grouped.get("page-1")).toEqual([bob]);
  });

  it("keeps a user present on two pages from two tabs on both pages", () => {
    const otherPage: PresenceUser = { ...alice, pageId: "page-2" };
    const grouped = groupPresenceByPage([alice, otherPage, carol]);

    expect(grouped.get("page-1")).toEqual([alice]);
    expect(grouped.get("page-2")).toEqual([otherPage, carol]);
  });
});

describe("initialsForName", () => {
  it("uses the first letters of the first two words", () => {
    expect(initialsForName("Alice Wonderland")).toBe("AW");
    expect(initialsForName("  ada   lovelace ")).toBe("AL");
  });

  it("handles single names and empty input", () => {
    expect(initialsForName("Alice")).toBe("A");
    expect(initialsForName("")).toBe("");
    expect(initialsForName("   ")).toBe("");
  });
});
