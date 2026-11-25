import type { AgentBudget } from '@renote/contracts';
import { fail, one, stmt } from './util';

export const DAILY_TOKENS = 100_000;
export const OUTPUT_TOKENS = 2000;
export const CLASSIFIER_TOKENS = 512;
export const INPUT_BYTES = 16_000;

export function usageDay() { return new Date().toISOString().slice(0, 10); }

export async function budgetFor(db: D1Database, userId: string, day = usageDay()): Promise<AgentBudget> {
  const row = await one<{ tokens: number }>(db, 'SELECT tokens FROM agent_usage WHERE user_id=? AND day=?', userId, day);
  const used = row?.tokens ?? 0;
  return { limit: DAILY_TOKENS, used, remaining: Math.max(0, DAILY_TOKENS - used), resetsAt: new Date(Date.parse(day) + 86400000).toISOString() };
}

export async function reserve(db: D1Database, userId: string, tokens: number) {
  const day = usageDay();
  // A single conditional UPSERT is atomic, including concurrent first requests.
  const row = await one(db, `INSERT INTO agent_usage(user_id,day,tokens) SELECT ?,?,? WHERE ?<=?
    ON CONFLICT(user_id,day) DO UPDATE SET tokens=tokens+excluded.tokens
    WHERE tokens+excluded.tokens<=? RETURNING tokens`, userId, day, tokens, tokens, DAILY_TOKENS, DAILY_TOKENS);
  if (!row) fail(429, 'LIMIT_EXCEEDED', 'Not enough AI budget for this request. Try a shorter selection or wait until the budget resets at midnight UTC.');
  return day;
}

export async function settle(db: D1Database, userId: string, day: string, reserved: number, actual: number) {
  await stmt(db, 'UPDATE agent_usage SET tokens=max(0,tokens+?) WHERE user_id=? AND day=?', actual - reserved, userId, day).run();
}
