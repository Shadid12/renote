export interface StoredAccount {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  verified: boolean;
  theme: "system" | "light" | "dark";
}

interface Store {
  accounts: StoredAccount[];
  sessions: Record<string, string>;
  tokens: Record<string, { email: string; purpose: "verify" | "reset"; expiresAt: number }>;
  resendAfter: Record<string, number>;
}

const EMPTY: Store = { accounts: [], sessions: {}, tokens: {}, resendAfter: {} };
const memory: Store = structuredClone(EMPTY);

export async function hashSecret(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function readStore(kv: AccountKv | undefined): Promise<Store> {
  if (!kv) return memory;
  const stored = await kv.get("store", "json");
  if (!isStore(stored)) return structuredClone(EMPTY);
  return stored;
}

export async function writeStore(kv: AccountKv | undefined, store: Store): Promise<void> {
  if (!kv) {
    memory.accounts = store.accounts;
    memory.sessions = store.sessions;
    memory.tokens = store.tokens;
    memory.resendAfter = store.resendAfter;
    return;
  }
  await kv.put("store", JSON.stringify(store));
}

export interface AccountKv {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
}

function isStore(value: unknown): value is Store {
  if (!value || typeof value !== "object") return false;
  const store = value as Partial<Store>;
  return Array.isArray(store.accounts) && !!store.sessions && !!store.tokens && !!store.resendAfter;
}
