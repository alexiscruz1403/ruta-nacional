import { toast } from 'sonner';
import { ApiRequestError, apiResponse } from '@/lib/api-client';

/**
 * Opens a ticket's PDF in a new tab. The tab is opened right away (inside the click, so it is
 * not blocked) and pointed to the presigned URL or to the PDF itself once the API answers.
 */
export async function openTicketPdf(purchaseCode: string, ticketCode: string): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const res = await apiResponse(
      `/purchases/${encodeURIComponent(purchaseCode)}/tickets/${encodeURIComponent(ticketCode)}/pdf`,
    );
    const url = res.headers.get('Content-Type')?.includes('application/json')
      ? ((await res.json()) as { url: string }).url
      : URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    tab?.close();
    toast.error(
      error instanceof ApiRequestError ? error.message : 'No pudimos abrir el PDF. Probá de nuevo.',
    );
  }
}
