import { z } from 'zod';

export const UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export const MAX_UPLOAD_MB = 5;

/** What the upload is for: decides the folder, the visibility and the allowed types. */
export const FILE_PURPOSES = ['COMPANY_LOGO', 'VEHICLE_PHOTO', 'INCIDENT_PHOTO'] as const;
export const filePurposeSchema = z.enum(FILE_PURPOSES);
export type FilePurpose = z.infer<typeof filePurposeSchema>;

export const createUploadSchema = z.object({
  purpose: filePurposeSchema,
  mimeType: z.enum(UPLOAD_MIME_TYPES, { error: 'Tipo de archivo no permitido.' }),
  size: z
    .number()
    .int()
    .positive('El archivo está vacío.')
    .max(MAX_UPLOAD_MB * 1024 * 1024, `El archivo supera el tamaño máximo de ${MAX_UPLOAD_MB} MB.`),
  originalName: z.string().trim().max(255).optional(),
});
export type CreateUploadInput = z.infer<typeof createUploadSchema>;

export interface UploadTicket {
  fileId: string;
  key: string;
  uploadUrl: string;
}

export interface FileUrl {
  url: string;
}
