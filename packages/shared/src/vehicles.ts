import { z } from 'zod';
import { optionalText, requiredText, uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';

export const VEHICLE_STATUSES = ['ACTIVE', 'MAINTENANCE', 'INACTIVE'] as const;
export const vehicleStatusSchema = z.enum(VEHICLE_STATUSES, { error: 'Elegí el estado.' });
export type VehicleStatus = z.infer<typeof vehicleStatusSchema>;

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  ACTIVE: 'Activo',
  MAINTENANCE: 'En taller',
  INACTIVE: 'Fuera de servicio',
};

/** Plates are stored without spaces or dashes and in uppercase ("AB 123 CD" → "AB123CD"). */
export function normalizePlate(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

export const plateSchema = z
  .string({ error: 'Ingresá la patente.' })
  .transform(normalizePlate)
  .pipe(
    z
      .string()
      .min(1, 'Ingresá la patente.')
      .regex(/^[A-Z0-9]{6,7}$/, 'Ingresá una patente válida, por ejemplo AB123CD o ABC123.'),
  );

export const MIN_VEHICLE_YEAR = 1980;

const yearSchema = z.coerce
  .number({ error: 'Ingresá el año.' })
  .int('Ingresá el año con cuatro dígitos.')
  .min(MIN_VEHICLE_YEAR, `El año va desde ${MIN_VEHICLE_YEAR}.`)
  .refine((y) => y <= new Date().getFullYear() + 1, 'El año no puede ser futuro.');

const nullableId = z.preprocess((v) => (v === '' ? null : v), uuidSchema.nullable().optional());

export const createVehicleSchema = z.object({
  plate: plateSchema,
  internalNumber: optionalText(10),
  brand: requiredText(60, 'La marca'),
  model: requiredText(60, 'El modelo'),
  year: yearSchema,
  layoutId: z.uuid({ error: 'Elegí el plano de asientos.' }),
  status: vehicleStatusSchema.default('ACTIVE'),
  photoFileId: nullableId,
});
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;

export const updateVehicleSchema = createVehicleSchema.partial().extend({
  status: vehicleStatusSchema.optional(),
});
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;

export const listVehiclesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: vehicleStatusSchema.optional(),
  layoutId: uuidSchema.optional(),
});
export type ListVehiclesQuery = z.infer<typeof listVehiclesQuerySchema>;

export interface Vehicle {
  id: string;
  plate: string;
  internalNumber: string | null;
  brand: string;
  model: string;
  year: number;
  layoutId: string;
  layoutName: string;
  capacity: number;
  status: VehicleStatus;
  photoFileId: string | null;
  photoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}
