import { onlineManager } from '@tanstack/react-query';

/**
 * `placeholderData` of the lists: keeps the previous page while the next one loads. Not without
 * signal, where the next one never arrives and the old rows would pass for the ones asked.
 */
export function keepPreviousOnline<T>(previous: T | undefined): T | undefined {
  return onlineManager.isOnline() ? previous : undefined;
}
