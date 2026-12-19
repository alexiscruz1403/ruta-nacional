import {
  type AuditAction,
  type AuditEntity,
  type AuditLogEntry,
  INCIDENT_TYPE_LABELS,
  type IncidentType,
  PAYMENT_PROVIDER_LABELS,
  type PaymentProvider,
  ROLE_LABELS,
  ROUTE_DIRECTION_LABELS,
  type Role,
  type RouteDirection,
  VEHICLE_STATUS_LABELS,
  type VehicleStatus,
  describeDays,
} from '@boleteria/shared';
import { describeDeparture, formatDate, formatDateTime, formatMoney, plural } from '@/lib/format';

/**
 * Turns the codes of the audit log into Spanish (docs/DESIGN.md §6.2, Auditoría): the API
 * stores `CASH_PAYMENT`, `purchases` and `{ status: [a, b] }`; people read "Registró un pago en
 * efectivo", "Compra BL-2HF8LM" and "El estado pasó de Programado a Cancelado".
 */
export interface AuditSentence {
  /** "Marta Sosa" or "Proceso automático". */
  who: string;
  /** "Administrador", or null for automatic processes. */
  role: string | null;
  /** "Canceló un viaje". */
  what: string;
  /** "Viaje L2 del sáb 12 dic a las 09:00". */
  about: string;
  /** Sentences with the details, each one ending in a period. */
  details: string[];
  /** Detail screen of the entity, when there is one. */
  href: string | null;
}

type Meta = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/** Indefinite and definite forms: "una sucursal", "la sucursal". */
const NOUNS: Record<AuditEntity, [string, string]> = {
  users: ['un usuario', 'el usuario'],
  company_settings: ['la configuración de la empresa', 'la configuración de la empresa'],
  branches: ['una sucursal', 'la sucursal'],
  terminals: ['una terminal', 'la terminal'],
  stops: ['una parada', 'la parada'],
  vehicles: ['un vehículo', 'el vehículo'],
  seat_layouts: ['un plano', 'el plano'],
  drivers: ['un conductor', 'el conductor'],
  lines: ['una línea', 'la línea'],
  routes: ['un recorrido', 'el recorrido'],
  schedules: ['un horario', 'el horario'],
  trips: ['un viaje', 'el viaje'],
  purchases: ['una compra', 'la compra'],
  incidents: ['una incidencia', 'la incidencia'],
};

function tripText(m: Meta): string | null {
  const line = str(m.lineCode);
  const at = str(m.departureAt);
  if (!line || !at) return null;
  const places =
    str(m.origin) && str(m.destination) ? `, ${str(m.origin)} a ${str(m.destination)}` : '';
  return `${describeDeparture(line, at)}${places}`;
}

/** What the entry is about, from the snapshot in `meta`. */
export function aboutOf(entity: AuditEntity, meta: Meta | null): string {
  const m = meta ?? {};
  switch (entity) {
    case 'users':
    case 'drivers':
      return str(m.fullName) ?? (entity === 'users' ? 'Usuario' : 'Conductor');
    case 'company_settings':
      return 'Configuración de la empresa';
    case 'branches':
      return `Sucursal ${str(m.name) ?? ''}`.trim();
    case 'terminals':
      return `Terminal ${str(m.name) ?? ''}`.trim();
    case 'stops':
      return [`Parada ${str(m.name) ?? ''}`.trim(), str(m.city)].filter(Boolean).join(', ');
    case 'vehicles': {
      const plate = str(m.plate);
      const internal = str(m.internalNumber);
      if (!plate) return 'Vehículo';
      return internal ? `Vehículo ${plate}, interno ${internal}` : `Vehículo ${plate}`;
    }
    case 'seat_layouts':
      return `Plano ${str(m.name) ?? ''}`.trim();
    case 'lines':
      return [`Línea ${str(m.code) ?? ''}`.trim(), str(m.name)].filter(Boolean).join(' ');
    case 'routes': {
      const dir = str(m.direction) as RouteDirection | null;
      const label = dir ? ROUTE_DIRECTION_LABELS[dir].toLowerCase() : null;
      return `Recorrido${label ? ` de ${label}` : ''}${str(m.lineCode) ? ` de la línea ${str(m.lineCode)}` : ''}`;
    }
    case 'schedules': {
      if (!str(m.lineCode)) return 'Varios horarios';
      return `Horario ${str(m.lineCode)}${str(m.firstDeparture) ? ` de las ${str(m.firstDeparture)}` : ''}`;
    }
    case 'trips':
      return tripText(m) ? `Viaje ${tripText(m)}` : 'Viaje';
    case 'purchases':
      return `Compra ${str(m.code) ?? ''}`.trim();
    case 'incidents': {
      const type = str(m.type) as IncidentType | null;
      const label = type ? INCIDENT_TYPE_LABELS[type] : 'Incidencia';
      return tripText(m) ? `${label} en el viaje ${tripText(m)}` : label;
    }
  }
}

function whatOf(action: AuditAction, entity: AuditEntity, automatic: boolean): string {
  const [a, the] = NOUNS[entity];
  switch (action) {
    case 'CREATED':
      return entity === 'trips' ? 'Creó un viaje adicional' : `Creó ${a}`;
    case 'UPDATED':
      if (entity === 'drivers') return 'Actualizó la licencia de un conductor';
      return entity === 'company_settings' ? `Editó ${the}` : `Editó ${a}`;
    case 'ACTIVATED':
      return `Reactivó ${a}`;
    case 'DEACTIVATED':
      return `Dio de baja ${a}`;
    case 'DELETED':
      return `Borró ${a}`;
    case 'STOPS_REPLACED':
      return 'Cambió las paradas de un recorrido';
    case 'PATH_UPDATED':
      return 'Cambió el trazado de un recorrido';
    case 'TRIPS_GENERATED':
      return 'Generó viajes';
    case 'ASSIGNED':
      return 'Asignó un viaje';
    case 'CANCELLED':
      return 'Canceló un viaje';
    case 'STARTED':
      return 'Inició un viaje';
    case 'FINISHED':
      return 'Finalizó un viaje';
    case 'CASH_PAYMENT':
      return 'Registró un pago en efectivo';
    case 'CARD_PAYMENT':
      return 'Registró un pago con tarjeta';
    case 'PAID':
      return 'La compra quedó pagada';
    case 'TICKETS_CANCELLED':
      return 'Canceló boletos';
    case 'REFUNDED':
      return automatic ? 'Se hizo un reintegro' : 'Registró un reintegro';
    case 'RESOLVED':
      return 'Resolvió una incidencia';
  }
}

// ─── Field changes ────────────────────────────────────────────────────────────

const FIELDS: Record<string, string> = {
  name: 'el nombre',
  fullName: 'el nombre',
  city: 'la ciudad',
  province: 'la provincia',
  address: 'la dirección',
  phone: 'el teléfono',
  email: 'el email',
  lat: 'la latitud',
  lng: 'la longitud',
  active: 'el estado',
  role: 'el rol',
  branchId: 'la sucursal',
  docNumber: 'el documento',
  plate: 'la patente',
  internalNumber: 'el número de interno',
  brand: 'la marca',
  model: 'el modelo',
  year: 'el año',
  layoutId: 'el plano',
  capacity: 'la capacidad',
  status: 'el estado',
  photoFileId: 'la foto',
  code: 'el código',
  direction: 'el sentido',
  legalName: 'la razón social',
  tradeName: 'el nombre comercial',
  taxId: 'el CUIT',
  logoFileId: 'el logo',
  seatHoldMinutes: 'los minutos de reserva',
  cancelMinHours: 'las horas para cancelar',
  refundPercent: 'el porcentaje de reintegro',
  cancelPolicy: 'el texto de la política de cancelación',
  licenseNumber: 'el número de licencia',
  licenseCategory: 'la categoría de la licencia',
  licenseExpiresAt: 'el vencimiento de la licencia',
  firstDeparture: 'la primera salida',
  lastDeparture: 'la última salida',
  frequencyMinutes: 'la frecuencia',
  daysOfWeek: 'los días',
  validFrom: 'el inicio de la vigencia',
  validTo: 'el fin de la vigencia',
  defaultVehicleLabel: 'el vehículo por defecto',
  defaultDriverName: 'el conductor por defecto',
  vehicle: 'el vehículo',
  driver: 'el conductor',
  terminalId: 'la terminal',
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A value as people read it, or null when it is better left out (ids, long texts). */
export function formatValue(field: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (field.endsWith('Id')) return null;
  if (typeof value === 'boolean') {
    if (field === 'active') return value ? 'activo' : 'dado de baja';
    return value ? 'sí' : 'no';
  }
  if (field === 'role') return ROLE_LABELS[value as Role] ?? String(value);
  if (field === 'status') return VEHICLE_STATUS_LABELS[value as VehicleStatus] ?? String(value);
  if (field === 'direction') return ROUTE_DIRECTION_LABELS[value as RouteDirection] ?? null;
  if (field === 'daysOfWeek' && typeof value === 'number') return describeDays(value);
  if (field === 'frequencyMinutes') return `cada ${String(value)} min`;
  if (field === 'refundPercent') return `${Number(value).toLocaleString('es-AR')} %`;
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDateTime(value);
    if (value.length > 60) return null;
    return value;
  }
  if (typeof value === 'number') return value.toLocaleString('es-AR');
  return null;
}

/** "El teléfono pasó de 0261 400 a 0261 500." and its variants. */
export function changeSentence(field: string, before: unknown, after: unknown): string {
  const label = FIELDS[field] ?? 'un dato';
  const a = formatValue(field, before);
  const b = formatValue(field, after);
  if (a && b) return `${capitalize(label)} pasó de ${a} a ${b}.`;
  if (b) return `${capitalize(label)} quedó en ${b}.`;
  if (a && (after === null || after === undefined || after === '')) {
    return `Quitó ${label} (${a}).`;
  }
  return `Cambió ${label}.`;
}

// ─── Details per action ───────────────────────────────────────────────────────

function actionDetails(entry: AuditLogEntry): string[] {
  const m = entry.meta ?? {};
  const money = (v: unknown) => (str(v) || num(v) !== null ? formatMoney(String(v)) : null);
  switch (entry.action) {
    case 'CANCELLED': {
      const out = str(m.reason) ? [`Motivo: ${str(m.reason)}.`] : [];
      const purchases = num(m.purchases) ?? 0;
      out.push(
        purchases === 0
          ? 'No tenía boletos vendidos, así que no hubo reintegros.'
          : `Se reintegraron ${money(m.refunded)} de ${plural(purchases, 'compra')}.`,
      );
      return out;
    }
    case 'TRIPS_GENERATED': {
      const created = num(m.created) ?? 0;
      const out = [
        `${capitalize(plural(created, 'viaje'))} del ${formatDate(String(m.from))} al ${formatDate(String(m.to))}.`,
      ];
      const unassigned = num(m.unassigned) ?? 0;
      if (unassigned > 0)
        out.push(`${capitalize(plural(unassigned, 'quedó', 'quedaron'))} sin asignar.`);
      return out;
    }
    case 'CASH_PAYMENT': {
      const out = [`Cobró ${money(m.total)} y recibió ${money(m.amountReceived)}.`];
      if (str(m.change) && Number(m.change) > 0) out.push(`Dio ${money(m.change)} de vuelto.`);
      return out;
    }
    case 'CARD_PAYMENT':
      return [
        `Cobró ${money(m.total)}.`,
        ...(str(m.operationNumber) ? [`Número de operación ${str(m.operationNumber)}.`] : []),
      ];
    case 'PAID':
      return [
        `Se acreditaron ${money(m.total)} en Mercado Pago.`,
        ...(m.late === true ? ['El pago llegó después de que venció la reserva.'] : []),
      ];
    case 'TICKETS_CANCELLED': {
      const seats = Array.isArray(m.seats) ? (m.seats as number[]) : [];
      const out = [
        seats.length === 1 ? `Asiento ${seats[0]}.` : `Asientos ${seats.join(', ')}.`,
        `Reintegro: ${money(m.refund) ?? formatMoney('0')}.`,
      ];
      if (m.withinPolicy === false) out.push('Fuera del plazo de la política de cancelación.');
      return out;
    }
    case 'REFUNDED': {
      const provider = str(m.provider) as PaymentProvider | null;
      return [
        `${money(m.amount)}${provider ? ` por ${PAYMENT_PROVIDER_LABELS[provider]}` : ''}.`,
        ...(str(m.reason) ? [`Motivo: ${str(m.reason)}.`] : []),
      ];
    }
    case 'STARTED':
    case 'FINISHED': {
      const noShow = num(m.noShow) ?? 0;
      return noShow > 0
        ? [
            `${capitalize(plural(noShow, 'pasajero'))} ${noShow === 1 ? 'quedó' : 'quedaron'} como No se presentó.`,
          ]
        : [];
    }
    case 'PATH_UPDATED': {
      const [before, after] = (entry.diff?.legs ?? []) as [unknown, unknown];
      return typeof after === 'number'
        ? [
            `Ahora ${after === 1 ? 'sigue' : 'siguen'} el camino real ${plural(after, 'tramo')}${typeof before === 'number' ? ` (antes ${before})` : ''}.`,
          ]
        : [];
    }
    case 'STOPS_REPLACED': {
      const [before, after] = (entry.diff?.stops ?? []) as [unknown, unknown];
      return typeof after === 'number'
        ? [
            `Ahora tiene ${plural(after, 'parada')}${typeof before === 'number' ? ` (antes ${before})` : ''}.`,
          ]
        : [];
    }
    default:
      return [];
  }
}

function hrefOf(entry: AuditLogEntry): string | null {
  const m = entry.meta ?? {};
  switch (entry.entity) {
    case 'trips':
      return entry.entityId ? `/admin/viajes/${entry.entityId}` : null;
    case 'purchases':
      return str(m.code) ? `/admin/compras/${str(m.code)}` : null;
    case 'incidents':
      return str(m.tripId) ? `/admin/viajes/${str(m.tripId)}` : null;
    case 'seat_layouts':
      return entry.entityId && entry.action !== 'DELETED'
        ? `/admin/planos?id=${entry.entityId}`
        : null;
    default:
      return null;
  }
}

/** The whole entry in natural language. */
export function describeAudit(entry: AuditLogEntry): AuditSentence {
  const automatic = entry.user === null;
  const details = [...actionDetails(entry)];
  if (entry.diff && entry.action !== 'STOPS_REPLACED' && entry.action !== 'PATH_UPDATED') {
    for (const [field, [before, after]] of Object.entries(entry.diff)) {
      // Becoming inactive already reads in the action ("Dio de baja").
      if (field === 'active' && entry.action !== 'UPDATED') continue;
      details.push(changeSentence(field, before, after));
    }
  }
  if (entry.meta?.passwordChanged === true) details.push('Cambió la contraseña.');
  return {
    who: entry.user?.fullName ?? 'Proceso automático',
    role: entry.user ? ROLE_LABELS[entry.user.role] : null,
    what: whatOf(entry.action, entry.entity, automatic),
    about: aboutOf(entry.entity, entry.meta),
    details,
    href: hrefOf(entry),
  };
}

/** Labels for the filters. */
export const AUDIT_ENTITY_LABELS: Record<AuditEntity, string> = {
  users: 'Usuarios',
  company_settings: 'Configuración',
  branches: 'Sucursales',
  terminals: 'Terminales',
  stops: 'Paradas',
  vehicles: 'Vehículos',
  seat_layouts: 'Planos',
  drivers: 'Conductores',
  lines: 'Líneas',
  routes: 'Recorridos',
  schedules: 'Horarios',
  trips: 'Viajes',
  purchases: 'Compras',
  incidents: 'Incidencias',
};
