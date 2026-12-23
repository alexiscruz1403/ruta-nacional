import { type Random, pick } from '../random';

export const FIRST_NAMES = [
  'Juan',
  'María',
  'Carlos',
  'Laura',
  'Pablo',
  'Valeria',
  'Andrés',
  'Florencia',
  'Martín',
  'Camila',
  'Sergio',
  'Natalia',
  'Gabriel',
  'Paula',
  'Federico',
  'Julieta',
  'Ricardo',
  'Daniela',
  'Nicolás',
  'Romina',
  'Esteban',
  'Carolina',
  'Gonzalo',
  'Micaela',
  'Leandro',
  'Verónica',
  'Matías',
  'Agustina',
  'Rubén',
  'Noelia',
  'Ezequiel',
  'Mariana',
  'Fabián',
  'Soledad',
  'Hernán',
  'Lorena',
  'Cristian',
  'Belén',
  'Marcelo',
  'Rocío',
  'Facundo',
  'Milagros',
] as const;

export const LAST_NAMES = [
  'Pérez',
  'Gómez',
  'Fernández',
  'Martínez',
  'Romero',
  'Díaz',
  'Torres',
  'Ruiz',
  'Álvarez',
  'Herrera',
  'Aguirre',
  'Sánchez',
  'Molina',
  'Castro',
  'Ortega',
  'Silva',
  'Núñez',
  'Rojas',
  'Vera',
  'Quiroga',
  'Ledesma',
  'Peralta',
  'Godoy',
  'Cabrera',
  'Ponce',
  'Villalba',
  'Maldonado',
  'Farías',
  'Bustos',
  'Coronel',
  'Arias',
  'Ibarra',
  'Toledo',
  'Mansilla',
  'Leiva',
  'Cáceres',
  'Suárez',
  'Navarro',
  'Correa',
  'Roldán',
  'Benegas',
] as const;

export interface Person {
  firstName: string;
  lastName: string;
}

export const randomPerson = (random: Random): Person => ({
  firstName: pick(random, FIRST_NAMES),
  lastName: pick(random, LAST_NAMES),
});

/** The nth person of the staff: no two alike in the first 1722 (42 x 41, with no common factor). */
export const staffPerson = (n: number): Person => ({
  firstName: FIRST_NAMES[n % FIRST_NAMES.length]!,
  lastName: LAST_NAMES[(n * 7 + 3) % LAST_NAMES.length]!,
});

/** `Andrés Núñez` as `andres.nunez`, for emails. */
export const emailName = (p: Person): string =>
  `${p.firstName}.${p.lastName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** 25 to 55 million. */
export const randomDni = (random: Random): string =>
  String(25_000_000 + Math.floor(random() * 30_000_000));
