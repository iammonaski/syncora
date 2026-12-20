import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { DbExecutor } from "./index";
import { pages } from "./schema";

export interface PageRow {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export async function listPagesForWorkspace(
  db: DbExecutor,
  workspaceId: string
): Promise<PageRow[]> {
  return db
    .select()
    .from(pages)
    .where(and(eq(pages.workspaceId, workspaceId), isNull(pages.deletedAt)))
    .orderBy(asc(pages.position));
}

/** Every page row in the workspace, including soft-deleted ones. */
export async function listAllPagesForWorkspace(
  db: DbExecutor,
  workspaceId: string
): Promise<PageRow[]> {
  return db
    .select()
    .from(pages)
    .where(eq(pages.workspaceId, workspaceId))
    .orderBy(asc(pages.position));
}

export async function getPage(db: DbExecutor, pageId: string) {
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  return page ?? null;
}

export async function listSiblingPositions(
  db: DbExecutor,
  workspaceId: string,
  parentId: string | null,
  excludeId?: string
) {
  const rows = await db
    .select({ id: pages.id, position: pages.position })
    .from(pages)
    .where(
      and(
        eq(pages.workspaceId, workspaceId),
        parentId === null
          ? isNull(pages.parentId)
          : eq(pages.parentId, parentId),
        isNull(pages.deletedAt)
      )
    )
    .orderBy(asc(pages.position));
  return excludeId ? rows.filter((row) => row.id !== excludeId) : rows;
}

export async function insertPage(
  db: DbExecutor,
  values: {
    workspaceId: string;
    parentId: string | null;
    title: string;
    icon: string | null;
    position: string;
    createdBy: string;
  }
) {
  const [created] = await db.insert(pages).values(values).returning();
  return created ?? null;
}

export async function updatePageTitle(
  db: DbExecutor,
  pageId: string,
  title: string
) {
  const [updated] = await db
    .update(pages)
    .set({ title, updatedAt: new Date() })
    .where(and(eq(pages.id, pageId), isNull(pages.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function updatePageIcon(
  db: DbExecutor,
  pageId: string,
  icon: string | null
) {
  const [updated] = await db
    .update(pages)
    .set({ icon, updatedAt: new Date() })
    .where(and(eq(pages.id, pageId), isNull(pages.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function updatePageParent(
  db: DbExecutor,
  pageId: string,
  parentId: string | null,
  position: string
) {
  const [updated] = await db
    .update(pages)
    .set({ parentId, position, updatedAt: new Date() })
    .where(eq(pages.id, pageId))
    .returning();
  return updated ?? null;
}

export async function softDeletePages(
  db: DbExecutor,
  pageIds: string[]
): Promise<void> {
  if (pageIds.length === 0) return;
  await db
    .update(pages)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(inArray(pages.id, pageIds));
}

export async function restorePage(
  db: DbExecutor,
  pageId: string,
  position: string
) {
  const [updated] = await db
    .update(pages)
    .set({ deletedAt: null, position, updatedAt: new Date() })
    .where(and(eq(pages.id, pageId), isNotNull(pages.deletedAt)))
    .returning();
  return updated ?? null;
}
