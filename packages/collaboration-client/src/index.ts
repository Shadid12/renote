/**
 * Approved document-provider boundary.
 * The production adapter is implemented in FE-11. This package only freezes
 * the interface so later editor work cannot invent a parallel contract.
 */

export type DocumentConnectionState =
  | "connecting"
  | "synced"
  | "saving"
  | "saved"
  | "offline-with-pending-changes"
  | "read-only"
  | "error";

export interface DocumentProvider {
  readonly pageId: string;
  connect(): Promise<void>;
  disconnect(): void;
  getState(): DocumentConnectionState;
}
