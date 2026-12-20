export interface TreePage {
  id: string;
  parentId: string | null;
  position: string;
  title: string;
  icon: string | null;
}

export interface TreePageNode extends TreePage {
  children: TreePageNode[];
}

function comparePosition(a: TreePage, b: TreePage): number {
  if (a.position < b.position) return -1;
  if (a.position > b.position) return 1;
  return 0;
}

/** Build a nested tree from a flat list, ordered by `position` in each level. */
export function buildTree<T extends TreePage>(pages: T[]): TreePageNode[] {
  const nodes = new Map<string, TreePageNode>();
  for (const page of pages) {
    nodes.set(page.id, { ...page, children: [] });
  }

  const roots: TreePageNode[] = [];
  for (const node of nodes.values()) {
    const parent =
      node.parentId !== null ? nodes.get(node.parentId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortLevel = (level: TreePageNode[]) => {
    level.sort(comparePosition);
    for (const node of level) {
      sortLevel(node.children);
    }
  };
  sortLevel(roots);

  return roots;
}

/** Return the IDs of every descendant of `pageId`. */
export function getDescendantIds(pages: TreePage[], pageId: string): string[] {
  if (!pages.some((page) => page.id === pageId)) return [];

  const childrenByParent = new Map<string, string[]>();
  for (const page of pages) {
    if (page.parentId === null) continue;
    const list = childrenByParent.get(page.parentId) ?? [];
    list.push(page.id);
    childrenByParent.set(page.parentId, list);
  }

  const result: string[] = [];
  const visited = new Set<string>([pageId]);
  const stack = [...(childrenByParent.get(pageId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    stack.push(...(childrenByParent.get(id) ?? []));
  }
  return result;
}

/** True if moving `pageId` under `newParentId` would create a cycle. */
export function wouldCreateCycle(
  pages: TreePage[],
  pageId: string,
  newParentId: string | null
): boolean {
  if (newParentId === null) return false;
  if (newParentId === pageId) return true;
  return getDescendantIds(pages, pageId).includes(newParentId);
}

/** Return the path from the root to `pageId`, inclusive. */
export function getBreadcrumbs<T extends TreePage>(
  pages: T[],
  pageId: string
): T[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const path: T[] = [];
  let current = byId.get(pageId);
  const seen = new Set<string>();

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.push(current);
    current =
      current.parentId !== null ? byId.get(current.parentId) : undefined;
  }

  return path.reverse();
}
