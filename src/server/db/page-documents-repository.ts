import { eq } from "drizzle-orm";
import type { Database } from "./index";
import { pageDocuments, pages } from "./schema";

export async function loadPageDocumentState(
  db: Database,
  pageId: string
): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ state: pageDocuments.state })
    .from(pageDocuments)
    .where(eq(pageDocuments.pageId, pageId));
  if (!row) return null;
  return new Uint8Array(row.state);
}

export async function savePageDocumentState(
  db: Database,
  pageId: string,
  state: Uint8Array
): Promise<void> {
  const buffer = Buffer.from(state);
  const now = new Date();
  await db.transaction(async (tx) => {
    // Lock the page row first, in the same order as page/workspace deletion
    // cascades. If the page (or its workspace) is being or has been deleted,
    // SELECT ... FOR UPDATE waits for the delete and then finds no row, so the
    // store becomes a clean no-op instead of failing on the page_documents FK.
    const [page] = await tx
      .select({ id: pages.id })
      .from(pages)
      .where(eq(pages.id, pageId))
      .for("update");
    if (!page) return;

    await tx
      .insert(pageDocuments)
      .values({ pageId, state: buffer, updatedAt: now })
      .onConflictDoUpdate({
        target: pageDocuments.pageId,
        set: { state: buffer, updatedAt: now },
      });
    await tx.update(pages).set({ updatedAt: now }).where(eq(pages.id, pageId));
  });
}
