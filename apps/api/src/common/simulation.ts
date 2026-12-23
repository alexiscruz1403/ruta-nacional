import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage<true>();

/**
 * Runs an action of the demo's simulated users. It goes through the same services as a real one,
 * but nothing leaves the server: no emails and no PDFs nobody asked for.
 */
export const runSimulated = <T>(action: () => Promise<T>): Promise<T> => store.run(true, action);

export const isSimulated = (): boolean => store.getStore() === true;
