import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import { PrismaClient, type UserRole } from '../src/generated/prisma/client';

/**
 * Demo data (SPEC §10). Idempotent: running it twice leaves the same result.
 * Rows are looked up by a natural key (name, email) and updated in place.
 */

/** Shared password of the demo users (also in the README). */
export const DEMO_PASSWORD = 'demo1234';

const BRANCHES = [
  {
    name: 'Casa central Retiro',
    city: 'Buenos Aires',
    address: 'Av. Antártida Argentina 1250, local 12',
    phone: '011 4311-0000',
  },
  { name: 'Sucursal Rosario', city: 'Rosario', address: 'Cafferata 702', phone: '0341 437-0000' },
  { name: 'Sucursal Córdoba', city: 'Córdoba', address: 'Bv. Perón 380', phone: '0351 434-0000' },
] as const;

const TERMINALS = [
  {
    name: 'Terminal de Retiro',
    city: 'Buenos Aires',
    province: 'Buenos Aires',
    address: 'Av. Antártida Argentina 1250',
    lat: -34.5889,
    lng: -58.3746,
    branch: 'Casa central Retiro',
  },
  {
    name: 'Terminal Mariano Moreno',
    city: 'Rosario',
    province: 'Santa Fe',
    address: 'Cafferata 702',
    lat: -32.9419,
    lng: -60.6639,
    branch: 'Sucursal Rosario',
  },
  {
    name: 'Terminal de Córdoba',
    city: 'Córdoba',
    province: 'Córdoba',
    address: 'Bv. Perón 380',
    lat: -31.4241,
    lng: -64.1757,
    branch: 'Sucursal Córdoba',
  },
  {
    name: 'Terminal de Mar del Plata',
    city: 'Mar del Plata',
    province: 'Buenos Aires',
    address: 'Av. Pedro Luro 4500',
    lat: -37.9934,
    lng: -57.5704,
    branch: null,
  },
  {
    name: 'Terminal del Sol',
    city: 'Mendoza',
    province: 'Mendoza',
    address: 'Av. Gobernador Videla 100',
    lat: -32.8935,
    lng: -68.8302,
    branch: null,
  },
  {
    name: 'Terminal de Santa Fe',
    city: 'Santa Fe',
    province: 'Santa Fe',
    address: 'Belgrano 2910',
    lat: -31.6407,
    lng: -60.7006,
    branch: null,
  },
] as const;

const USERS: { email: string; fullName: string; role: UserRole; branch?: string }[] = [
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

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL to run the seed.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    const company = {
      legalName: 'Ruta Nacional Transporte S.A.',
      tradeName: 'Ruta Nacional',
      taxId: '30-71234567-8',
      email: 'contacto@rutanacional.example',
      phone: '0810-555-7882',
      cancelPolicy:
        'Podés cancelar hasta 24 horas antes de la salida. Te reintegramos el 80 % del valor del boleto.',
    };
    await prisma.companySettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...company },
      update: company,
    });

    const branchIds = new Map<string, string>();
    for (const b of BRANCHES) {
      const existing = await prisma.branch.findFirst({ where: { name: b.name } });
      const row = existing
        ? await prisma.branch.update({ where: { id: existing.id }, data: { ...b, active: true } })
        : await prisma.branch.create({ data: b });
      branchIds.set(b.name, row.id);
    }

    for (const { branch, ...t } of TERMINALS) {
      const data = {
        ...t,
        branchId: branch ? (branchIds.get(branch) ?? null) : null,
        active: true,
      };
      const existing = await prisma.terminal.findFirst({ where: { name: t.name } });
      if (existing) await prisma.terminal.update({ where: { id: existing.id }, data });
      else await prisma.terminal.create({ data });
    }

    const passwordHash = await hash(DEMO_PASSWORD);
    const now = new Date();
    for (const u of USERS) {
      const data = {
        fullName: u.fullName,
        role: u.role,
        branchId: u.branch ? (branchIds.get(u.branch) ?? null) : null,
        passwordHash,
        active: true,
        emailVerifiedAt: now,
      };
      await prisma.user.upsert({
        where: { email: u.email },
        create: { email: u.email, ...data },
        update: data,
      });
    }

    console.log(
      `Seed: company, ${BRANCHES.length} branches, ${TERMINALS.length} terminals, ${USERS.length} demo users.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
