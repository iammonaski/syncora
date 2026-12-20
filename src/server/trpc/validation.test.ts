import { describe, expect, it } from "vitest";
import {
  createPageSchema,
  pageTitleSchema,
  renamePageSchema,
} from "@/shared/schemas";

const pageId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";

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
