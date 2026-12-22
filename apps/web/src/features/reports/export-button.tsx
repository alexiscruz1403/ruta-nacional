'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiRequestError, apiResponse } from '@/lib/api-client';

/**
 * Downloads a CSV export. The API answers with a presigned R2 URL (asked for as JSON, since the
 * web sends its access token instead of a cookie) or, without R2, with the file itself.
 */
export async function downloadCsv(path: string): Promise<void> {
  const res = await apiResponse(path);
  if (res.headers.get('Content-Type')?.includes('application/json')) {
    const { url } = (await res.json()) as { url: string };
    window.location.assign(url);
    return;
  }
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'reporte.csv';
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** "Exportar CSV" with the filters on screen; failures go to a toast with the API's reason. */
export function ExportButton({ path, label = 'Exportar CSV' }: { path: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await downloadCsv(path);
    } catch (error) {
      toast.error(
        error instanceof ApiRequestError
          ? error.message
          : 'No pudimos generar el archivo. Probá de nuevo.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="line" onClick={() => void run()} needsConnection loading={busy}>
      {busy ? null : <Download aria-hidden />}
      {busy ? 'Generando…' : label}
    </Button>
  );
}
