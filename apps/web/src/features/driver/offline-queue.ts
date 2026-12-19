import { type BoardingStatus, type ControlKind, type CreateIncidentInput } from '@boleteria/shared';
import { ApiRequestError } from '@/lib/api-client';

/** A photo taken without signal: uploaded when the incident is sent. */
export interface QueuedPhoto {
  name: string;
  type: string;
  blob: Blob;
}

export type QueuedPayload =
  | { type: 'control'; action: ControlKind }
  | { type: 'boarding'; code: string; status: BoardingStatus; stopOrder?: number }
  | {
      type: 'incident';
      input: Omit<CreateIncidentInput, 'occurredAt'>;
      photos: QueuedPhoto[];
    };

/** An action done without signal (SPEC §7, Etapa 9), waiting to reach the API. */
export interface QueuedAction {
  id: string;
  /** Driver who did it: another one signing in on the device never sends it. */
  userId: string;
  tripId: string;
  /** When it happened; the API keeps this time. */
  occurredAt: string;
  /** What the strip and the conflict list say, e.g. "Asiento 14 a bordo". */
  label: string;
  payload: QueuedPayload;
  attempts: number;
  /** Not before this time (backoff after a network or server error). */
  retryAt: string | null;
  /** The API refused it (409 or a validation error): shown until the driver dismisses it. */
  conflict: string | null;
}

export interface QueueStorage {
  load(): Promise<QueuedAction[]>;
  save(actions: QueuedAction[]): Promise<void>;
}

/** 2 s, 4 s, 8 s… up to a minute. */
export function backoffMs(attempts: number): number {
  return Math.min(2 ** attempts * 1000, 60_000);
}

/** Whether a failure is worth retrying: no answer, or the server failed. */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiRequestError)) return true;
  return error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500;
}

export interface FlushResult {
  sent: QueuedAction[];
  conflicts: QueuedAction[];
  /** Still waiting (no signal or a server error stopped the run). */
  waiting: number;
}

/**
 * The queue of one device. Actions go out in the order they were done; a retryable failure
 * stops the run so nothing overtakes it, and a refusal is kept as a conflict without blocking
 * the rest.
 */
export class OfflineQueue {
  private running: Promise<FlushResult> | null = null;

  constructor(
    private readonly storage: QueueStorage,
    private readonly onChange: (actions: QueuedAction[]) => void = () => undefined,
  ) {}

  list(): Promise<QueuedAction[]> {
    return this.storage.load();
  }

  async add(
    action: Omit<QueuedAction, 'id' | 'attempts' | 'retryAt' | 'conflict'>,
  ): Promise<QueuedAction> {
    const entry: QueuedAction = {
      ...action,
      id: crypto.randomUUID(),
      attempts: 0,
      retryAt: null,
      conflict: null,
    };
    await this.write([...(await this.storage.load()), entry]);
    return entry;
  }

  /** Drops a conflict the driver already read. */
  async dismiss(id: string): Promise<void> {
    await this.write((await this.storage.load()).filter((a) => a.id !== id));
  }

  /** Replaces an action (e.g. its photos already uploaded). */
  async update(entry: QueuedAction): Promise<void> {
    await this.write((await this.storage.load()).map((a) => (a.id === entry.id ? entry : a)));
  }

  /**
   * Sends the pending actions of `userId`. One run at a time: a second call while running
   * waits for the same result.
   */
  flush(
    userId: string,
    send: (action: QueuedAction, queue: OfflineQueue) => Promise<void>,
    now: () => number = Date.now,
  ): Promise<FlushResult> {
    this.running ??= this.run(userId, send, now).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(
    userId: string,
    send: (action: QueuedAction, queue: OfflineQueue) => Promise<void>,
    now: () => number,
  ): Promise<FlushResult> {
    const result: FlushResult = { sent: [], conflicts: [], waiting: 0 };
    const pending = (await this.storage.load()).filter(
      (a) => a.userId === userId && a.conflict === null,
    );
    for (let i = 0; i < pending.length; i++) {
      const action = pending[i]!;
      if (action.retryAt && +new Date(action.retryAt) > now()) {
        result.waiting = pending.length - i;
        break;
      }
      try {
        await send(action, this);
        await this.write((await this.storage.load()).filter((a) => a.id !== action.id));
        result.sent.push(action);
      } catch (error) {
        const current = (await this.storage.load()).find((a) => a.id === action.id) ?? action;
        if (isRetryable(error)) {
          const attempts = current.attempts + 1;
          await this.update({
            ...current,
            attempts,
            retryAt: new Date(now() + backoffMs(attempts)).toISOString(),
          });
          result.waiting = pending.length - i;
          break;
        }
        const conflict = error instanceof ApiRequestError ? error.message : 'No se pudo enviar.';
        await this.update({ ...current, conflict });
        result.conflicts.push({ ...current, conflict });
      }
    }
    return result;
  }

  private async write(actions: QueuedAction[]): Promise<void> {
    await this.storage.save(actions);
    this.onChange(actions);
  }
}
