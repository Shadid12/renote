import type { Actor, Env } from './env';
export type AppContext = { Bindings: Env; Variables: { actor: Actor; requestId: string; operationId: string; publicLinkToken: string } };
