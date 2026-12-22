import { type Role } from './auth';

/**
 * Demo accounts, one per role: the seed creates them and the login offers them as one click
 * accesses. They are public on purpose, this is a portfolio demo.
 */
export const DEMO_PASSWORD = 'demo1234';

export interface DemoUser {
  email: string;
  fullName: string;
  role: Role;
  /** Name of the seller's branch in the seed. */
  branch?: string;
}

export const DEMO_USERS: readonly DemoUser[] = [
  { email: 'admin@demo.com', fullName: 'Marta Sosa', role: 'ADMIN' },
  { email: 'operador@demo.com', fullName: 'Gustavo Ríos', role: 'OPERATOR' },
  {
    email: 'vendedor@demo.com',
    fullName: 'Lucía Ferreyra',
    role: 'SELLER',
    branch: 'Casa central Retiro',
  },
  { email: 'conductor@demo.com', fullName: 'Ramón Acosta', role: 'DRIVER' },
  { email: 'cliente@demo.com', fullName: 'Sofía Benítez', role: 'CUSTOMER' },
];
