import { describe, expect, it } from "vitest";
import {
  buildTree,
  getBreadcrumbs,
  getDescendantIds,
  wouldCreateCycle,
  type TreePage,
} from "./tree";

const pages: TreePage[] = [
  { id: "root", parentId: null, position: "V", title: "Root", icon: null },
  { id: "a", parentId: "root", position: "A", title: "A", icon: null },
  { id: "b", parentId: "root", position: "B", title: "B", icon: null },
  { id: "a1", parentId: "a", position: "A", title: "A1", icon: null },
  { id: "a2", parentId: "a", position: "B", title: "A2", icon: null },
  { id: "a1x", parentId: "a1", position: "A", title: "A1x", icon: null },
];

describe("tree rules", () => {
  it("builds a nested tree ordered by position", () => {
    const tree = buildTree(pages);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.id).toBe("root");
    expect(tree[0]!.children.map((c) => c.id)).toEqual(["a", "b"]);
    expect(tree[0]!.children[0]!.children.map((c) => c.id)).toEqual([
      "a1",
      "a2",
    ]);
    expect(
      tree[0]!.children[0]!.children[0]!.children.map((c) => c.id)
    ).toEqual(["a1x"]);
  });

  it("lists all descendants, not including the page itself", () => {
    const descendants = getDescendantIds(pages, "a");
    expect([...descendants].sort()).toEqual(["a1", "a1x", "a2"]);
    expect(getDescendantIds(pages, "b")).toEqual([]);
  });

  it("rejects moving a page under itself or a descendant", () => {
    expect(wouldCreateCycle(pages, "a", "a")).toBe(true);
    expect(wouldCreateCycle(pages, "a", "a1")).toBe(true);
    expect(wouldCreateCycle(pages, "a", "a1x")).toBe(true);
    expect(wouldCreateCycle(pages, "a", "b")).toBe(false);
    expect(wouldCreateCycle(pages, "a", null)).toBe(false);
  });

  it("builds breadcrumbs from the root to the page", () => {
    const crumbs = getBreadcrumbs(pages, "a1x");
    expect(crumbs.map((p) => p.id)).toEqual(["root", "a", "a1", "a1x"]);
    expect(getBreadcrumbs(pages, "missing")).toEqual([]);
  });
});
