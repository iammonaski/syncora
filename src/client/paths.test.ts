import { describe, expect, it } from "vitest";
import { getPageIdFromPathname } from "./paths";

describe("getPageIdFromPathname", () => {
  it("returns the page id for a page route", () => {
    expect(getPageIdFromPathname("/w/ws-1/p/page-1", "ws-1")).toBe("page-1");
  });

  it("ignores routes for another workspace and the workspace home", () => {
    expect(getPageIdFromPathname("/w/ws-2/p/page-1", "ws-1")).toBeNull();
    expect(getPageIdFromPathname("/w/ws-1", "ws-1")).toBeNull();
    expect(getPageIdFromPathname(null, "ws-1")).toBeNull();
  });

  it("decodes URL-encoded page ids", () => {
    expect(getPageIdFromPathname("/w/ws-1/p/page%201", "ws-1")).toBe("page 1");
  });
});
