import { type FilePurpose, type UploadTicket } from '@boleteria/shared';
import { api } from './api-client';

/**
 * Browser upload straight to R2 (SPEC §6.5): presigned PUT, then the API confirms with HeadObject.
 * XHR instead of fetch to report progress.
 */
export async function uploadFile(
  file: File,
  purpose: FilePurpose,
  onProgress: (percent: number) => void,
): Promise<{ id: string; url: string | null }> {
  const ticket = await api<UploadTicket>('/files/upload-url', {
    method: 'POST',
    json: { purpose, mimeType: file.type, size: file.size, originalName: file.name },
  });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', ticket.uploadUrl);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error('No pudimos subir el archivo. Probá de nuevo.'));
    xhr.onerror = () => reject(new Error('No pudimos subir el archivo. Revisá tu conexión.'));
    xhr.send(file);
  });
  return api(`/files/${ticket.fileId}/confirm`, { method: 'POST' });
}
