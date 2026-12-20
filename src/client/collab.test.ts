import { describe, expect, it } from "vitest";
import { isTerminalCollabClose } from "./collab";

describe("isTerminalCollabClose", () => {
  it("allows reconnecting after an access change so role changes re-authenticate", () => {
    expect(isTerminalCollabClose(4403, "access-changed")).toBe(false);
  });

  it("stops reconnecting when access is permanently gone", () => {
    expect(isTerminalCollabClose(4403, "workspace-deleted")).toBe(true);
    expect(isTerminalCollabClose(4404, "page-deleted")).toBe(true);
  });

  it("keeps normal reconnect behaviour for transient closes", () => {
    expect(isTerminalCollabClose(1006, "abnormal closure")).toBe(false);
    expect(isTerminalCollabClose(1001, "server-restart")).toBe(false);
  });
});
