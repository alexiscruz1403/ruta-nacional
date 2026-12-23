import { type IncidentType } from '@boleteria/shared';
import { type Random, between, chance, hashOf, pick, randomFrom } from './random';

/**
 * What happens on a trip of the demo: delays, incidents, and who does not show up. Everything
 * comes from the trip's id, so the seed (which writes the past) and the simulation (which plays
 * the present) agree without storing a plan. Ids change every day, and the plans with them.
 */

const MINUTE = 60_000;

export interface PlanTrip {
  id: string;
  departureAt: Date;
  stops: readonly { stopOrder: number; minutesFromStart: number; dwellMinutes: number }[];
}

export interface PlannedStop {
  stopOrder: number;
  arrivalAt: Date;
  /** Null at the last stop. */
  departureAt: Date | null;
}

export interface PlannedIncident {
  type: IncidentType;
  description: string;
  delayMinutes: number | null;
  /** Next stop of the bus when it happens. */
  stopOrder: number;
  reportedAt: Date;
}

export interface TripPlan {
  /** Minutes late at the last stop. */
  finalDelay: number;
  stops: PlannedStop[];
  incidents: PlannedIncident[];
  finishedAt: Date;
}

/** The longest delay of any trip: shorter than the rest of a bus between two trips. */
export const MAX_DELAY_MINUTES = 75;
/** A delay never takes more than this share of the trip. */
const MAX_DELAY_SHARE = 0.16;
/** Passengers of the first stop start boarding this long before the departure. */
export const BOARDING_LEAD_MINUTES = 20;

const SERIOUS: readonly [IncidentType, string][] = [
  ['MECHANICAL', 'Falla en el sistema de aire. Se detiene la unidad para una reparación rápida.'],
  ['MECHANICAL', 'Pinchadura de un neumático. Hacemos el cambio en la banquina.'],
  ['ROAD', 'Corte total de la ruta por una manifestación. Esperamos que habiliten el paso.'],
  ['ROAD', 'Niebla cerrada: se circula en caravana y a baja velocidad.'],
  [
    'ACCIDENT',
    'Accidente entre otros vehículos sobre la ruta. Tránsito detenido, sin heridos a bordo.',
  ],
  ['DELAY', 'Demora larga en el control de Gendarmería por la revisión del equipaje.'],
];
const MILD: readonly [IncidentType, string][] = [
  ['DELAY', 'Tránsito lento en el acceso a la ciudad.'],
  ['DELAY', 'Control vehicular en la ruta: esperamos unos minutos para pasar.'],
  ['ROAD', 'Obra en la calzada con paso alternado.'],
  ['ROAD', 'Lluvia fuerte: bajamos la velocidad por precaución.'],
  ['DELAY', 'Demora en la carga de encomiendas en la parada anterior.'],
];
const MINOR: readonly [IncidentType, string][] = [
  ['PASSENGER', 'Un pasajero se descompuso. Recibió asistencia y sigue viaje.'],
  ['PASSENGER', 'Reclamo por un asiento repetido, resuelto a bordo.'],
  ['OTHER', 'No funciona el aire acondicionado del piso superior.'],
  ['OTHER', 'Equipaje olvidado en la bodega. Queda para entregar en la terminal.'],
  ['MECHANICAL', 'Testigo de temperatura encendido. Se controló y está normal.'],
];

const minutesAfter = (date: Date, minutes: number) => new Date(+date + minutes * MINUTE);

/** About 70 % on time, 22 % a little late and 8 % seriously late. */
function pickDelay(random: Random, duration: number): [kind: 'ok' | 'mild' | 'serious', n: number] {
  const cap = Math.min(MAX_DELAY_MINUTES, Math.floor(duration * MAX_DELAY_SHARE));
  const roll = random();
  if (roll < 0.7) return ['ok', between(random, 0, 4)];
  if (roll < 0.92) return ['mild', Math.min(cap, between(random, 7, 25))];
  return ['serious', Math.min(cap, between(random, 30, MAX_DELAY_MINUTES))];
}

export function planTrip(trip: PlanTrip): TripPlan {
  const random = randomFrom(trip.id);
  const last = trip.stops.length - 1;
  const [kind, finalDelay] = pickDelay(random, trip.stops[last]!.minutesFromStart);
  // The delay shows up on one leg; before it the bus is nearly on time.
  const slowLeg = between(random, 1, last);
  const before = Math.min(finalDelay, between(random, 0, 3));
  const delayAt = (i: number) => (i >= slowLeg ? finalDelay : before);

  const stops = trip.stops.map((s, i): PlannedStop => {
    const arrivalAt = minutesAfter(trip.departureAt, s.minutesFromStart + delayAt(i));
    return {
      stopOrder: s.stopOrder,
      arrivalAt,
      departureAt:
        i === last
          ? null
          : i === 0
            ? arrivalAt
            : minutesAfter(arrivalAt, Math.max(2, s.dwellMinutes)),
    };
  });

  const incidents: PlannedIncident[] = [];
  const report = (list: readonly [IncidentType, string][], leg: number, delay: number | null) => {
    const [type, description] = pick(random, list);
    const from = +stops[leg - 1]!.departureAt!;
    const reportedAt = new Date(from + (+stops[leg]!.arrivalAt - from) * (0.25 + random() * 0.5));
    incidents.push({
      type,
      description,
      delayMinutes: delay,
      stopOrder: stops[leg]!.stopOrder,
      reportedAt,
    });
  };
  if (kind === 'serious') report(SERIOUS, slowLeg, Math.max(1, finalDelay - before));
  else if (kind === 'mild' && chance(random, 0.4)) {
    report(MILD, slowLeg, Math.max(1, finalDelay - before));
  } else if (chance(random, 0.05)) report(MINOR, between(random, 1, last), null);

  return {
    finalDelay,
    stops,
    incidents,
    finishedAt: minutesAfter(stops[last]!.arrivalAt, 4),
  };
}

export interface PassengerPlan {
  /** Null when the passenger does not show up. */
  boardedAt: Date | null;
  alightedAt: Date | null;
}

/** When a passenger gets on and off. About 6 % never show up. */
export function planPassenger(
  plan: TripPlan,
  ticket: { id: string; fromOrder: number; toOrder: number },
): PassengerPlan {
  const random = randomFrom(ticket.id);
  const from = plan.stops.find((s) => s.stopOrder === ticket.fromOrder);
  const to = plan.stops.find((s) => s.stopOrder === ticket.toOrder);
  if (!from?.departureAt || !to || chance(random, 0.06)) {
    return { boardedAt: null, alightedAt: null };
  }
  const isFirst = from === plan.stops[0];
  const opens = isFirst ? +from.departureAt - BOARDING_LEAD_MINUTES * MINUTE : +from.arrivalAt;
  // Everybody is on board half a minute before the bus leaves.
  const boardedAt = new Date(opens + (+from.departureAt - 30_000 - opens) * random());
  return { boardedAt, alightedAt: new Date(+to.arrivalAt + random() * 2 * MINUTE) };
}

/** Which operator resolves an incident (as a number to take modulo) and when: 20 to 90 min later. */
export function planResolution(incident: { id: string; createdAt: Date }): {
  operator: number;
  resolvedAt: Date;
} {
  const random = randomFrom(incident.id);
  return {
    operator: hashOf(incident.id),
    resolvedAt: minutesAfter(incident.createdAt, between(random, 20, 90)),
  };
}

/** Share of the seat-segments a trip ends up selling, between the line's limits (percent). */
export const planLoad = (tripId: string, [min, max]: readonly [number, number]): number =>
  between(randomFrom(`${tripId}:load`), min, max) / 100;
