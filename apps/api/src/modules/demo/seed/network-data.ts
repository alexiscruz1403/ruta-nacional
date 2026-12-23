import { ALL_DAYS_MASK } from '@boleteria/shared';

/**
 * Network of the demo company: a terminal and a branch in every province, and lines that link
 * each province with its neighbours. Times and fares are plausible, not real timetables.
 */

export interface TerminalData {
  name: string;
  city: string;
  province: string;
  address: string;
  lat: number;
  lng: number;
  branch: { name: string; address: string; phone: string };
  /** Part of the staff emails: vendedor.<slug>@demo.com. The head office has the demo users. */
  slug: string | null;
}

const terminal = (
  slug: string | null,
  name: string,
  city: string,
  province: string,
  address: string,
  lat: number,
  lng: number,
  phone: string,
  branch: { name?: string; address?: string } = {},
): TerminalData => ({
  slug,
  name,
  city,
  province,
  address,
  lat,
  lng,
  branch: {
    name: branch.name ?? `Sucursal ${city}`,
    address: branch.address ?? `${address}, boletería`,
    phone,
  },
});

export const TERMINALS: readonly TerminalData[] = [
  terminal(
    null,
    'Terminal de Retiro',
    'Buenos Aires',
    'Ciudad Autónoma de Buenos Aires',
    'Av. Antártida Argentina 1250',
    -34.5889,
    -58.3746,
    '011 4311-0000',
    { name: 'Casa central Retiro', address: 'Av. Antártida Argentina 1250, local 12' },
  ),
  terminal(
    'rosario',
    'Terminal Mariano Moreno',
    'Rosario',
    'Santa Fe',
    'Cafferata 702',
    -32.9419,
    -60.6639,
    '0341 437-0000',
    { address: 'Cafferata 702' },
  ),
  terminal(
    'cordoba',
    'Terminal de Córdoba',
    'Córdoba',
    'Córdoba',
    'Bv. Perón 380',
    -31.4241,
    -64.1757,
    '0351 434-0000',
    { address: 'Bv. Perón 380' },
  ),
  terminal(
    'mardelplata',
    'Terminal de Mar del Plata',
    'Mar del Plata',
    'Buenos Aires',
    'Av. Pedro Luro 4500',
    -37.9934,
    -57.5704,
    '0223 491-0000',
  ),
  terminal(
    'mendoza',
    'Terminal del Sol',
    'Mendoza',
    'Mendoza',
    'Av. Gobernador Videla 100',
    -32.8935,
    -68.8302,
    '0261 431-0000',
  ),
  terminal(
    'santafe',
    'Terminal de Santa Fe',
    'Santa Fe',
    'Santa Fe',
    'Belgrano 2910',
    -31.6407,
    -60.7006,
    '0342 457-0000',
  ),
  terminal(
    'laplata',
    'Terminal de La Plata',
    'La Plata',
    'Buenos Aires',
    'Calle 42 y 4',
    -34.9056,
    -57.9546,
    '0221 427-0000',
  ),
  terminal(
    'catamarca',
    'Terminal de Catamarca',
    'San Fernando del Valle de Catamarca',
    'Catamarca',
    'Av. Güemes 850',
    -28.4746,
    -65.7795,
    '0383 443-0000',
    { name: 'Sucursal Catamarca' },
  ),
  terminal(
    'resistencia',
    'Terminal de Resistencia',
    'Resistencia',
    'Chaco',
    'Av. Malvinas Argentinas 1900',
    -27.4606,
    -59.0218,
    '0362 446-0000',
  ),
  terminal(
    'trelew',
    'Terminal de Trelew',
    'Trelew',
    'Chubut',
    'Urquiza 150',
    -43.2519,
    -65.3041,
    '0280 442-0000',
  ),
  terminal(
    'corrientes',
    'Terminal de Corrientes',
    'Corrientes',
    'Corrientes',
    'Av. Maipú 2400',
    -27.4913,
    -58.8069,
    '0379 447-0000',
  ),
  terminal(
    'parana',
    'Terminal de Paraná',
    'Paraná',
    'Entre Ríos',
    'Av. Ramírez 2598',
    -31.7413,
    -60.5115,
    '0343 422-0000',
  ),
  terminal(
    'formosa',
    'Terminal de Formosa',
    'Formosa',
    'Formosa',
    'Av. Gutnisky 2615',
    -26.1845,
    -58.2013,
    '0370 445-0000',
  ),
  terminal(
    'jujuy',
    'Terminal de San Salvador de Jujuy',
    'San Salvador de Jujuy',
    'Jujuy',
    'Ruta 66 y Av. Forestal',
    -24.2167,
    -65.2676,
    '0388 422-0000',
    { name: 'Sucursal Jujuy' },
  ),
  terminal(
    'santarosa',
    'Terminal de Santa Rosa',
    'Santa Rosa',
    'La Pampa',
    'Av. Luro 365',
    -36.6206,
    -64.2838,
    '02954 42-2000',
  ),
  terminal(
    'larioja',
    'Terminal de La Rioja',
    'La Rioja',
    'La Rioja',
    'Av. Ortiz de Ocampo 1900',
    -29.4351,
    -66.8583,
    '0380 442-0000',
  ),
  terminal(
    'posadas',
    'Terminal de Posadas',
    'Posadas',
    'Misiones',
    'Av. Quaranta 2570',
    -27.4005,
    -55.9219,
    '0376 445-0000',
  ),
  terminal(
    'neuquen',
    'Terminal de Neuquén',
    'Neuquén',
    'Neuquén',
    'Ruta 22 y Solalique',
    -38.9512,
    -68.1035,
    '0299 445-0000',
  ),
  terminal(
    'bariloche',
    'Terminal de Bariloche',
    'San Carlos de Bariloche',
    'Río Negro',
    'Av. 12 de Octubre 2400',
    -41.1336,
    -71.2833,
    '0294 443-0000',
    { name: 'Sucursal Bariloche' },
  ),
  terminal(
    'salta',
    'Terminal de Salta',
    'Salta',
    'Salta',
    'Av. Hipólito Yrigoyen 339',
    -24.7947,
    -65.4005,
    '0387 431-0000',
  ),
  terminal(
    'sanjuan',
    'Terminal de San Juan',
    'San Juan',
    'San Juan',
    'Estados Unidos 492 Sur',
    -31.5397,
    -68.5128,
    '0264 422-0000',
  ),
  terminal(
    'sanluis',
    'Terminal de San Luis',
    'San Luis',
    'San Luis',
    'Av. Santos Ortiz 1100',
    -33.2915,
    -66.3209,
    '0266 442-0000',
  ),
  terminal(
    'riogallegos',
    'Terminal de Río Gallegos',
    'Río Gallegos',
    'Santa Cruz',
    'Ruta 3 y Charlotte Fairchild',
    -51.6306,
    -69.2486,
    '02966 44-2000',
  ),
  terminal(
    'santiago',
    'Terminal de Santiago del Estero',
    'Santiago del Estero',
    'Santiago del Estero',
    'Chacabuco 550',
    -27.7889,
    -64.2689,
    '0385 422-0000',
  ),
  terminal(
    'ushuaia',
    'Terminal de Ushuaia',
    'Ushuaia',
    'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
    'Av. Maipú y Juana Fadul',
    -54.8071,
    -68.3043,
    '02901 43-2000',
  ),
  terminal(
    'tucuman',
    'Terminal de San Miguel de Tucumán',
    'San Miguel de Tucumán',
    'Tucumán',
    'Brígido Terán 350',
    -26.8361,
    -65.1948,
    '0381 430-0000',
    { name: 'Sucursal Tucumán' },
  ),
];

export interface StopData {
  name: string;
  city: string;
  province: string;
  address: string;
  lat: number;
  lng: number;
}

const stop = (
  name: string,
  province: string,
  address: string,
  lat: number,
  lng: number,
  city: string = name,
): StopData => ({ name, city, province, address, lat, lng });

/** Intermediate stops that are not terminals of the company. */
export const STOPS: readonly StopData[] = [
  stop('Zárate', 'Buenos Aires', 'Av. Lavalle 1200', -34.0981, -59.0286),
  stop(
    'San Nicolás',
    'Buenos Aires',
    'Av. Savio 1500',
    -33.3342,
    -60.2108,
    'San Nicolás de los Arroyos',
  ),
  stop('San Lorenzo', 'Santa Fe', 'Av. San Martín 1800', -32.7452, -60.7376),
  stop('Villa María', 'Córdoba', 'Bv. España 450', -32.4075, -63.2402),
  stop('Chascomús', 'Buenos Aires', 'Av. Lastra 300', -35.5774, -58.0089),
  stop('Dolores', 'Buenos Aires', 'Belgrano 450', -36.3132, -57.6792),
  stop('Maipú', 'Buenos Aires', 'Ruta 2 km 270', -36.8644, -57.8828),
  stop('Venado Tuerto', 'Santa Fe', 'Av. Santa Fe 1800', -33.7456, -61.9688),
  stop('Río Cuarto', 'Córdoba', 'Sobremonte 1600', -33.1232, -64.3493),
  stop('Avellaneda', 'Buenos Aires', 'Av. Mitre 750', -34.6627, -58.3649),
  stop('Quilmes', 'Buenos Aires', 'Av. Calchaquí 1200', -34.7406, -58.2766),
  stop('Trenque Lauquen', 'Buenos Aires', 'Ruta 5 km 445', -35.9716, -62.7326),
  stop('General Acha', 'La Pampa', 'Av. España 900', -37.3786, -64.6043),
  stop('Gualeguaychú', 'Entre Ríos', 'Bv. Jurado y Artigas', -33.0186, -58.5281),
  stop('Concordia', 'Entre Ríos', 'Justo 200', -31.3868, -58.0217),
  stop('Paso de los Libres', 'Corrientes', 'Av. San Martín 1900', -29.7119, -57.0866),
  stop('Victoria', 'Entre Ríos', 'Junín y Basualdo', -32.6184, -60.1547),
  stop('Reconquista', 'Santa Fe', 'Ruta 11 km 787', -29.1469, -59.6555),
  stop('Jesús María', 'Córdoba', 'Av. Juan B. Justo 600', -30.9815, -64.0942),
  stop('Termas de Río Hondo', 'Santiago del Estero', 'Las Heras 50', -27.4936, -64.8597),
  stop('Metán', 'Salta', '9 de Julio 300', -25.4963, -64.9723, 'San José de Metán'),
  stop('Cruz del Eje', 'Córdoba', 'Av. Eva Perón 500', -30.7262, -64.8039),
  stop('Patquía', 'La Rioja', 'Ruta 38 km 325', -30.0469, -66.8836),
  stop(
    'Sáenz Peña',
    'Chaco',
    'Av. Petris y Calle 19',
    -26.7852,
    -60.4388,
    'Presidencia Roque Sáenz Peña',
  ),
  stop('Monte Quemado', 'Santiago del Estero', 'Ruta 16 km 500', -25.8037, -62.8289),
  stop('Ituzaingó', 'Corrientes', 'Av. 9 de Julio 1400', -27.5819, -56.6823),
  stop('Piedra del Águila', 'Neuquén', 'Ruta 237 km 1448', -40.0482, -70.0743),
  stop('El Bolsón', 'Río Negro', 'Av. San Martín 2500', -41.9606, -71.5352),
  stop('Esquel', 'Chubut', 'Av. Alvear 1871', -42.9115, -71.3196),
  stop('Bahía Blanca', 'Buenos Aires', 'Brown 1700', -38.7302, -62.2545),
  stop('Viedma', 'Río Negro', 'Av. Perón y Guido', -40.8135, -62.9967),
  stop('Puerto Madryn', 'Chubut', 'Ávila 350', -42.7661, -65.0408),
  stop('Comodoro Rivadavia', 'Chubut', 'Pellegrini 730', -45.8656, -67.4822),
  stop('Caleta Olivia', 'Santa Cruz', 'Av. Tierra del Fuego 850', -46.4406, -67.5281),
  stop('Puerto San Julián', 'Santa Cruz', 'Av. San Martín 1552', -49.3057, -67.7299),
  stop(
    'Río Grande',
    'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
    'Obligado 100',
    -53.7877,
    -67.7097,
  ),
  stop(
    'Tolhuin',
    'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
    'Av. de los Selknam 100',
    -54.5108,
    -67.1955,
  ),
];

/** Outbound stops: [stop name, minutes from the origin, dwell, cumulative fare]. */
export type LegData = readonly [string, number, number, number];

/** One departure a day, or one every `every` minutes from `first` to `last`. */
export interface DepartureData {
  first: string;
  last?: string;
  every?: number;
  days?: number;
}

export type LayoutName =
  | 'Semicama 44'
  | 'Doble piso 60'
  | 'Cama ejecutivo 27'
  | 'Mixto 49'
  | 'Minibús 19'
  | 'Cama suite 22';

export interface LineData {
  code: string;
  name: string;
  outbound: string;
  return: string;
  legs: readonly LegData[];
  /** Both directions run the same departures a week, so every bus that goes comes back. */
  departures: { outbound: readonly DepartureData[]; return: readonly DepartureData[] };
  /** Layouts of the line's buses, in turns. */
  layouts: readonly LayoutName[];
  /** Range of the share of seat-segments a trip sells, in percent. */
  load: readonly [number, number];
}

/** The short line of conductor@demo.com: always one trip in progress or about to leave. */
export const DEMO_DRIVER_LINE = 'L5';

const FRIDAY_TO_SUNDAY = 16 | 32 | 64;

const line = (
  code: string,
  [from, to]: readonly [string, string],
  legs: readonly LegData[],
  outbound: readonly DepartureData[],
  back: readonly DepartureData[],
  layouts: readonly LayoutName[],
  load: readonly [number, number],
  names: { line?: string } = {},
): LineData => ({
  code,
  name: names.line ?? `${from} a ${to}`,
  outbound: `${from} a ${to}`,
  return: `${to} a ${from}`,
  legs,
  departures: { outbound, return: back },
  layouts,
  load,
});

const at = (...times: string[]): DepartureData[] => times.map((first) => ({ first }));

export const LINES: readonly LineData[] = [
  line(
    'L1',
    ['Retiro', 'Córdoba'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Zárate', 80, 5, 7800],
      ['San Nicolás', 165, 5, 13200],
      ['Terminal Mariano Moreno', 250, 15, 18500],
      ['Villa María', 465, 10, 33000],
      ['Terminal de Córdoba', 615, 0, 42000],
    ],
    at('07:00', '14:00', '22:30'),
    at('08:00', '13:00', '21:30'),
    ['Semicama 44', 'Doble piso 60'],
    [45, 80],
    { line: 'Buenos Aires a Córdoba' },
  ),
  line(
    'L2',
    ['Retiro', 'Mar del Plata'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Chascomús', 120, 5, 9800],
      ['Dolores', 200, 10, 15500],
      ['Maipú', 255, 5, 19800],
      ['Terminal de Mar del Plata', 330, 0, 26500],
    ],
    [
      { first: '08:00', last: '20:00', every: 240 },
      { first: '10:00', days: FRIDAY_TO_SUNDAY },
    ],
    [
      { first: '06:00', last: '18:00', every: 240 },
      { first: '17:00', days: FRIDAY_TO_SUNDAY },
    ],
    ['Doble piso 60', 'Semicama 44', 'Mixto 49'],
    [35, 75],
    { line: 'Buenos Aires a Mar del Plata' },
  ),
  line(
    'L3',
    ['Rosario', 'Mendoza'],
    [
      ['Terminal Mariano Moreno', 0, 0, 0],
      ['Venado Tuerto', 150, 5, 11000],
      ['Río Cuarto', 330, 20, 24000],
      ['Terminal de San Luis', 560, 15, 39000],
      ['Terminal del Sol', 800, 0, 56000],
    ],
    at('08:30', '20:00'),
    at('07:30', '19:00'),
    ['Doble piso 60', 'Cama ejecutivo 27'],
    [40, 80],
  ),
  line(
    'L4',
    ['Retiro', 'Santa Fe'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Zárate', 80, 5, 7500],
      ['San Nicolás', 170, 5, 13000],
      ['Terminal Mariano Moreno', 260, 15, 19500],
      ['San Lorenzo', 320, 5, 23000],
      ['Terminal de Santa Fe', 430, 0, 29500],
    ],
    at('09:30', '17:30'),
    at('06:30', '15:00'),
    ['Mixto 49', 'Semicama 44'],
    [30, 65],
    { line: 'Buenos Aires a Santa Fe' },
  ),
  line(
    DEMO_DRIVER_LINE,
    ['Retiro', 'La Plata'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Avellaneda', 20, 3, 1800],
      ['Quilmes', 40, 3, 3000],
      ['Terminal de La Plata', 75, 0, 4500],
    ],
    [{ first: '00:00', last: '21:00', every: 180 }],
    [{ first: '01:30', last: '22:30', every: 180 }],
    ['Minibús 19'],
    [45, 80],
    { line: 'Buenos Aires a La Plata' },
  ),
  line(
    'L6',
    ['Retiro', 'Neuquén'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Trenque Lauquen', 345, 15, 27000],
      ['Terminal de Santa Rosa', 490, 20, 37000],
      ['General Acha', 585, 5, 43500],
      ['Terminal de Neuquén', 920, 0, 69000],
    ],
    at('13:30', '20:30'),
    at('12:00', '19:30'),
    ['Doble piso 60', 'Cama suite 22'],
    [40, 80],
    { line: 'Buenos Aires a Neuquén' },
  ),
  line(
    'L7',
    ['Retiro', 'Posadas'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Zárate', 80, 5, 7800],
      ['Gualeguaychú', 180, 10, 14500],
      ['Concordia', 345, 15, 26000],
      ['Paso de los Libres', 500, 10, 41000],
      ['Terminal de Posadas', 750, 0, 61000],
    ],
    at('12:30', '20:00'),
    at('11:00', '19:00'),
    ['Doble piso 60', 'Cama ejecutivo 27'],
    [40, 80],
    { line: 'Buenos Aires a Posadas' },
  ),
  line(
    'L8',
    ['Retiro', 'Paraná'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['San Nicolás', 165, 5, 13200],
      ['Terminal Mariano Moreno', 250, 15, 18500],
      ['Victoria', 335, 5, 23500],
      ['Terminal de Paraná', 430, 0, 30500],
    ],
    at('08:15', '23:00'),
    at('07:15', '22:15'),
    ['Semicama 44', 'Mixto 49'],
    [35, 70],
    { line: 'Buenos Aires a Paraná' },
  ),
  line(
    'L9',
    ['Santa Fe', 'Formosa'],
    [
      ['Terminal de Santa Fe', 0, 0, 0],
      ['Reconquista', 240, 10, 20000],
      ['Terminal de Resistencia', 395, 20, 33000],
      ['Terminal de Formosa', 540, 0, 44000],
    ],
    at('07:45', '21:00'),
    at('08:45', '20:15'),
    ['Semicama 44', 'Doble piso 60'],
    [35, 70],
  ),
  line(
    'L10',
    ['Córdoba', 'Tucumán'],
    [
      ['Terminal de Córdoba', 0, 0, 0],
      ['Jesús María', 50, 5, 3500],
      ['Terminal de Santiago del Estero', 330, 15, 27000],
      ['Termas de Río Hondo', 400, 5, 32000],
      ['Terminal de San Miguel de Tucumán', 480, 0, 37000],
    ],
    at('09:00', '22:00'),
    at('08:00', '21:15'),
    ['Doble piso 60', 'Semicama 44'],
    [40, 80],
  ),
  line(
    'L11',
    ['Tucumán', 'Jujuy'],
    [
      ['Terminal de San Miguel de Tucumán', 0, 0, 0],
      ['Metán', 140, 5, 9500],
      ['Terminal de Salta', 260, 15, 17500],
      ['Terminal de San Salvador de Jujuy', 370, 0, 23500],
    ],
    at('07:30', '16:00'),
    at('06:45', '15:15'),
    ['Semicama 44', 'Mixto 49'],
    [35, 75],
  ),
  line(
    'L12',
    ['Córdoba', 'Catamarca'],
    [
      ['Terminal de Córdoba', 0, 0, 0],
      ['Cruz del Eje', 145, 10, 8500],
      ['Terminal de La Rioja', 370, 15, 25500],
      ['Terminal de Catamarca', 490, 0, 34000],
    ],
    at('10:00'),
    at('09:15'),
    ['Mixto 49', 'Semicama 44'],
    [30, 65],
  ),
  line(
    'L13',
    ['Mendoza', 'La Rioja'],
    [
      ['Terminal del Sol', 0, 0, 0],
      ['Terminal de San Juan', 140, 15, 9500],
      ['Patquía', 420, 5, 32000],
      ['Terminal de La Rioja', 475, 0, 35500],
    ],
    at('07:00', '21:45'),
    at('08:30', '20:45'),
    ['Semicama 44'],
    [30, 65],
  ),
  line(
    'L14',
    ['Corrientes', 'Salta'],
    [
      ['Terminal de Corrientes', 0, 0, 0],
      ['Terminal de Resistencia', 35, 10, 1800],
      ['Sáenz Peña', 160, 10, 11500],
      ['Monte Quemado', 370, 10, 27500],
      ['Metán', 600, 5, 45000],
      ['Terminal de Salta', 725, 0, 53000],
    ],
    at('19:30'),
    at('18:30'),
    ['Doble piso 60', 'Cama ejecutivo 27'],
    [35, 75],
  ),
  line(
    'L15',
    ['Corrientes', 'Posadas'],
    [
      ['Terminal de Corrientes', 0, 0, 0],
      ['Ituzaingó', 165, 5, 13500],
      ['Terminal de Posadas', 245, 0, 19500],
    ],
    at('08:00', '17:00'),
    at('07:00', '16:30'),
    ['Semicama 44', 'Mixto 49'],
    [30, 70],
  ),
  line(
    'L16',
    ['Neuquén', 'Bariloche'],
    [
      ['Terminal de Neuquén', 0, 0, 0],
      ['Piedra del Águila', 170, 15, 14500],
      ['Terminal de Bariloche', 335, 0, 27500],
    ],
    at('08:30', '15:30'),
    at('07:30', '14:30'),
    ['Mixto 49', 'Semicama 44'],
    [40, 80],
  ),
  line(
    'L17',
    ['Bariloche', 'Trelew'],
    [
      ['Terminal de Bariloche', 0, 0, 0],
      ['El Bolsón', 120, 10, 8500],
      ['Esquel', 265, 20, 19000],
      ['Terminal de Trelew', 750, 0, 56000],
    ],
    at('20:00'),
    at('19:00'),
    ['Cama ejecutivo 27'],
    [35, 75],
  ),
  line(
    'L18',
    ['Retiro', 'Trelew'],
    [
      ['Terminal de Retiro', 0, 0, 0],
      ['Bahía Blanca', 520, 25, 40000],
      ['Viedma', 740, 15, 57000],
      ['Puerto Madryn', 1040, 10, 79000],
      ['Terminal de Trelew', 1095, 0, 83000],
    ],
    at('18:00'),
    at('14:00'),
    ['Cama suite 22', 'Doble piso 60'],
    [40, 80],
    { line: 'Buenos Aires a Trelew' },
  ),
  line(
    'L19',
    ['Trelew', 'Río Gallegos'],
    [
      ['Terminal de Trelew', 0, 0, 0],
      ['Comodoro Rivadavia', 265, 20, 23000],
      ['Caleta Olivia', 340, 10, 28500],
      ['Puerto San Julián', 615, 15, 51000],
      ['Terminal de Río Gallegos', 850, 0, 72000],
    ],
    at('17:30'),
    at('16:30'),
    ['Cama ejecutivo 27', 'Doble piso 60'],
    [30, 70],
  ),
  line(
    'L20',
    ['Río Gallegos', 'Ushuaia'],
    [
      ['Terminal de Río Gallegos', 0, 0, 0],
      ['Río Grande', 480, 20, 42000],
      ['Tolhuin', 600, 5, 50000],
      ['Terminal de Ushuaia', 710, 0, 57000],
    ],
    at('08:00'),
    at('07:00'),
    ['Semicama 44'],
    [35, 75],
  ),
];

export const daysOf = (d: DepartureData): number => d.days ?? ALL_DAYS_MASK;
