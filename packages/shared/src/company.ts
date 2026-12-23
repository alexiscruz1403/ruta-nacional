import { z } from 'zod';
import { emailSchema, optionalText, requiredText, uuidSchema } from './common';

const CUIT = /^\d{2}-?\d{8}-?\d$/;

export const updateCompanySchema = z.object({
  legalName: requiredText(150, 'La razón social'),
  tradeName: requiredText(150, 'El nombre de fantasía'),
  taxId: z
    .string({ error: 'Ingresá el CUIT.' })
    .trim()
    .regex(CUIT, 'Ingresá un CUIT válido (ej. 30-12345678-9).'),
  email: z.preprocess((v) => (v === '' ? null : v), emailSchema.nullable().optional()),
  phone: optionalText(30),
  logoFileId: uuidSchema.nullable().optional(),
  seatHoldMinutes: z.coerce
    .number({ error: 'Ingresá los minutos.' })
    .int('Usá un número entero.')
    .min(3, 'El mínimo es 3 minutos.')
    .max(30, 'El máximo es 30 minutos.'),
  cancelMinHours: z.coerce
    .number({ error: 'Ingresá las horas.' })
    .int('Usá un número entero.')
    .min(0, 'No puede ser negativo.')
    .max(168, 'El máximo es 168 horas.'),
  refundPercent: z.coerce
    .number({ error: 'Ingresá el porcentaje.' })
    .min(0, 'No puede ser negativo.')
    .max(100, 'El máximo es 100 %.'),
  cancelPolicy: optionalText(2000),
});
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export interface Company {
  legalName: string;
  tradeName: string;
  taxId: string;
  email: string | null;
  phone: string | null;
  logoFileId: string | null;
  logoUrl: string | null;
  seatHoldMinutes: number;
  cancelMinHours: number;
  /** Decimal as a string (SPEC RNF17: never float for money or percentages). */
  refundPercent: string;
  cancelPolicy: string | null;
  updatedAt: string;
}

/** What the public site needs: contact, hold minutes and cancellation policy (GET /company/public). */
export interface PublicCompany {
  /** Public demo: every midnight in Argentina the data starts over. */
  resetsDaily: boolean;
  legalName: string;
  tradeName: string;
  taxId: string;
  email: string | null;
  phone: string | null;
  seatHoldMinutes: number;
  cancelMinHours: number;
  refundPercent: string;
  cancelPolicy: string | null;
}
