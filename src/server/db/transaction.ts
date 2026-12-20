import { eq } from "drizzle-orm";
import type { Database, DatabaseTransaction } from "./index";
import { workspaces } from "./schema";

/**
 * Run `fn` in a transaction that holds a row lock on the workspace.
 * Every structural mutation for one workspace is serialised through this lock.
 */
export async function withWorkspaceLock<T>(
  db: Database,
  workspaceId: string,
  fn: (tx: DatabaseTransaction) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for("update");
    return fn(tx);
  });
}
