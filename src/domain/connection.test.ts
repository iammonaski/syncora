import { describe, expect, it } from "vitest";
import {
  connectionPillLabel,
  connectionStateAnnouncement,
  deriveConnectionPill,
} from "./connection";

describe("deriveConnectionPill", () => {
  it("is connected when online, connected and synced", () => {
    expect(
      deriveConnectionPill({
        online: true,
        status: "connected",
        synced: true,
        unsyncedChanges: 0,
      })
    ).toEqual({ kind: "connected", pendingChanges: 0 });
  });

  it("is connecting before the first sync completes", () => {
    expect(
      deriveConnectionPill({
        online: true,
        status: "connected",
        synced: false,
        unsyncedChanges: 0,
      }).kind
    ).toBe("connecting");
    expect(
      deriveConnectionPill({
        online: true,
        status: "connecting",
        synced: false,
        unsyncedChanges: 0,
      }).kind
    ).toBe("connecting");
  });

  it("is offline when the browser is offline and keeps pending changes", () => {
    expect(
      deriveConnectionPill({
        online: false,
        status: "connected",
        synced: true,
        unsyncedChanges: 3,
      })
    ).toEqual({ kind: "offline", pendingChanges: 3 });
  });

  it("is offline when the provider is disconnected", () => {
    expect(
      deriveConnectionPill({
        online: true,
        status: "disconnected",
        synced: false,
        unsyncedChanges: 2,
      })
    ).toEqual({ kind: "offline", pendingChanges: 2 });
  });

  it("clamps invalid or negative pending counts", () => {
    expect(
      deriveConnectionPill({
        online: false,
        status: "disconnected",
        synced: false,
        unsyncedChanges: -4,
      }).pendingChanges
    ).toBe(0);
  });
});

describe("connection pill labels", () => {
  it("formats each state", () => {
    expect(connectionPillLabel({ kind: "connected", pendingChanges: 0 })).toBe(
      "Connected"
    );
    expect(connectionPillLabel({ kind: "connecting", pendingChanges: 2 })).toBe(
      "Connecting"
    );
    expect(connectionPillLabel({ kind: "offline", pendingChanges: 0 })).toBe(
      "Offline"
    );
    expect(connectionPillLabel({ kind: "offline", pendingChanges: 1 })).toBe(
      "Offline, 1 change pending"
    );
    expect(connectionPillLabel({ kind: "offline", pendingChanges: 4 })).toBe(
      "Offline, 4 changes pending"
    );
  });

  it("announces state changes without the pending count changing per keystroke", () => {
    expect(
      connectionStateAnnouncement({ kind: "connected", pendingChanges: 0 })
    ).toBe("Connected");
    expect(
      connectionStateAnnouncement({ kind: "connecting", pendingChanges: 0 })
    ).toBe("Connecting");
    expect(
      connectionStateAnnouncement({ kind: "offline", pendingChanges: 1 })
    ).toBe("Offline");
    expect(
      connectionStateAnnouncement({ kind: "offline", pendingChanges: 9 })
    ).toBe("Offline");
  });
});
