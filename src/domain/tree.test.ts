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

describe("malformed tree inputs", () => {
  const cyclic: TreePage[] = [
    { id: "a", parentId: "b", position: "A", title: "A", icon: null },
    { id: "b", parentId: "a", position: "B", title: "B", icon: null },
    { id: "c", parentId: "a", position: "C", title: "C", icon: null },
  ];

  it("terminates without duplicates on cyclic input", () => {
    const fromA = getDescendantIds(cyclic, "a");
    expect([...fromA].sort()).toEqual(["b", "c"]);
    expect(new Set(fromA).size).toBe(fromA.length);
    expect(fromA).not.toContain("a");

    const fromB = getDescendantIds(cyclic, "b");
    expect([...fromB].sort()).toEqual(["a", "c"]);
    expect(new Set(fromB).size).toBe(fromB.length);
    expect(fromB).not.toContain("b");
  });

  it("handles self-parent cycles", () => {
    const selfParent: TreePage[] = [
      { id: "a", parentId: "a", position: "A", title: "A", icon: null },
    ];
    expect(getDescendantIds(selfParent, "a")).toEqual([]);
    expect(wouldCreateCycle(selfParent, "a", "a")).toBe(true);
    expect(wouldCreateCycle(selfParent, "a", null)).toBe(false);
  });

  it("keeps wouldCreateCycle safe on cyclic graphs", () => {
    expect(wouldCreateCycle(cyclic, "a", "b")).toBe(true);
    expect(wouldCreateCycle(cyclic, "a", "c")).toBe(true);
    expect(wouldCreateCycle(cyclic, "c", "a")).toBe(false);
    expect(wouldCreateCycle(cyclic, "a", null)).toBe(false);
  });

  it("dedupes repeated page entries", () => {
    const duplicates: TreePage[] = [
      { id: "root", parentId: null, position: "A", title: "R", icon: null },
      { id: "a", parentId: "root", position: "A", title: "A", icon: null },
      { id: "a", parentId: "root", position: "A", title: "A", icon: null },
      { id: "a1", parentId: "a", position: "A", title: "A1", icon: null },
    ];
    const descendants = getDescendantIds(duplicates, "root");
    expect(descendants.filter((id) => id === "a")).toHaveLength(1);
    expect(descendants.filter((id) => id === "a1")).toHaveLength(1);
    expect([...descendants].sort()).toEqual(["a", "a1"]);
  });

  it("treats pages with a missing parent as roots", () => {
    const orphans: TreePage[] = [
      { id: "o", parentId: "missing", position: "A", title: "O", icon: null },
      { id: "o1", parentId: "o", position: "A", title: "O1", icon: null },
    ];
    const tree = buildTree(orphans);
    expect(tree.map((node) => node.id)).toEqual(["o"]);
    expect(tree[0]!.children.map((child) => child.id)).toEqual(["o1"]);
    expect(getDescendantIds(orphans, "o")).toEqual(["o1"]);
    expect(getDescendantIds(orphans, "missing")).toEqual([]);
    expect(getBreadcrumbs(orphans, "o1").map((page) => page.id)).toEqual([
      "o",
      "o1",
    ]);
  });
});
