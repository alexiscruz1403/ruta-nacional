import { AsyncLocalStorage } from 'node:async_hooks';

/** Who is acting in the current request. Jobs and webhooks run without one. */
export interface AuditActor {
  userId: string | null;
  ip: string | null;
}

export const auditContext = new AsyncLocalStorage<AuditActor>();

export function currentActor(): AuditActor {
  return auditContext.getStore() ?? { userId: null, ip: null };
}
