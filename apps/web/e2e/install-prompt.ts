import { type Page } from '@playwright/test';

/**
 * Fires a synthetic beforeinstallprompt, the event Chromium sends when the page can be
 * installed. Its prompt() only records the call in window.__installPrompted, so no real
 * dialog opens.
 */
export async function offerInstall(page: Page, outcome: 'accepted' | 'dismissed' = 'accepted') {
  await page.evaluate((choice) => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as { __installPrompted: boolean }).__installPrompted = true;
      },
      userChoice: Promise.resolve({ outcome: choice }),
    });
    window.dispatchEvent(event);
  }, outcome);
}
