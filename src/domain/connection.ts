export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type ConnectionPillKind = "connected" | "connecting" | "offline";

export interface ConnectionPillState {
  kind: ConnectionPillKind;
  pendingChanges: number;
}

export interface ConnectionPillInputs {
  online: boolean;
  status: ConnectionStatus;
  synced: boolean;
  unsyncedChanges: number;
}

function normalizePending(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/** Derive the top-bar pill state from browser and provider signals. */
export function deriveConnectionPill(
  input: ConnectionPillInputs
): ConnectionPillState {
  const pendingChanges = normalizePending(input.unsyncedChanges);
  if (!input.online || input.status === "disconnected") {
    return { kind: "offline", pendingChanges };
  }
  if (input.status === "connected" && input.synced) {
    return { kind: "connected", pendingChanges };
  }
  return { kind: "connecting", pendingChanges };
}

/** Visible pill copy, including pending edits while offline. */
export function connectionPillLabel(state: ConnectionPillState): string {
  if (state.kind === "connected") return "Connected";
  if (state.kind === "connecting") return "Connecting";
  if (state.pendingChanges <= 0) return "Offline";
  const unit = state.pendingChanges === 1 ? "change" : "changes";
  return `Offline, ${state.pendingChanges} ${unit} pending`;
}

/**
 * Polite live-region copy. Deliberately excludes the pending count so screen
 * readers are not interrupted on every offline keystroke.
 */
export function connectionStateAnnouncement(
  state: ConnectionPillState
): string {
  if (state.kind === "connected") return "Connected";
  if (state.kind === "connecting") return "Connecting";
  return "Offline";
}
