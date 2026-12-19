import { ApiRequestError } from '@/lib/api-client';
import { OfflineQueue, type QueuedAction, backoffMs } from './offline-queue';

function memory() {
  let saved: QueuedAction[] = [];
  return {
    load: async () => saved,
    save: async (a: QueuedAction[]) => {
      saved = a;
    },
  };
}

const fail = (status: number, message = 'x') =>
  new ApiRequestError(status, { statusCode: status, error: 'E', message });

const boarding = (code: string, userId = 'd1') => ({
  userId,
  tripId: 't1',
  occurredAt: '2026-12-20T11:00:00.000Z',
  label: `Boleto ${code}`,
  payload: { type: 'boarding' as const, code, status: 'BOARDED' as const },
});

describe('OfflineQueue', () => {
  it('sends in order and empties the queue', async () => {
    const queue = new OfflineQueue(memory());
    await queue.add(boarding('TK-1'));
    await queue.add(boarding('TK-2'));
    const sent: string[] = [];
    const res = await queue.flush('d1', async (a) => {
      if (a.payload.type === 'boarding') sent.push(a.payload.code);
    });
    expect(sent).toEqual(['TK-1', 'TK-2']);
    expect(res).toMatchObject({ waiting: 0, conflicts: [] });
    expect(await queue.list()).toEqual([]);
  });

  it('stops at a network error, keeps the order and backs off', async () => {
    let now = 1_000_000;
    const queue = new OfflineQueue(memory());
    await queue.add(boarding('TK-1'));
    await queue.add(boarding('TK-2'));
    const send = vi.fn().mockRejectedValueOnce(fail(0));
    const first = await queue.flush('d1', send, () => now);
    expect(first.waiting).toBe(2);
    expect(send).toHaveBeenCalledTimes(1);
    const [head] = await queue.list();
    expect(head).toMatchObject({
      attempts: 1,
      retryAt: new Date(now + backoffMs(1)).toISOString(),
    });

    // Too early: nothing goes out.
    expect((await queue.flush('d1', send, () => now + 500)).waiting).toBe(2);
    expect(send).toHaveBeenCalledTimes(1);
    now += backoffMs(1);
    send.mockResolvedValue(undefined);
    expect(await queue.flush('d1', send, () => now)).toMatchObject({ waiting: 0 });
    expect(await queue.list()).toEqual([]);
  });

  it('keeps a refused action as a conflict and goes on with the rest', async () => {
    const queue = new OfflineQueue(memory());
    await queue.add(boarding('TK-1'));
    await queue.add(boarding('TK-2'));
    const res = await queue.flush('d1', async (a) => {
      if (a.payload.type === 'boarding' && a.payload.code === 'TK-1') {
        throw fail(409, 'El pasajero cambió mientras tanto.');
      }
    });
    expect(res.sent.map((a) => a.label)).toEqual(['Boleto TK-2']);
    expect(res.conflicts[0]).toMatchObject({ conflict: 'El pasajero cambió mientras tanto.' });
    const [left] = await queue.list();
    expect(left!.conflict).toBe('El pasajero cambió mientras tanto.');
    // Conflicts are not sent again; dismissing removes them.
    await queue.flush('d1', async () => {
      throw new Error('should not run');
    });
    await queue.dismiss(left!.id);
    expect(await queue.list()).toEqual([]);
  });

  it('only sends the actions of the driver signed in', async () => {
    const queue = new OfflineQueue(memory());
    await queue.add(boarding('TK-1', 'other'));
    const send = vi.fn();
    await queue.flush('d1', send);
    expect(send).not.toHaveBeenCalled();
    expect(await queue.list()).toHaveLength(1);
  });

  it('runs one flush at a time', async () => {
    const queue = new OfflineQueue(memory());
    await queue.add(boarding('TK-1'));
    const send = vi.fn(() => new Promise<void>((r) => setTimeout(r, 10)));
    await Promise.all([queue.flush('d1', send), queue.flush('d1', send)]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
