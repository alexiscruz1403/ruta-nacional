import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import { DEMO_PASSWORD } from '@boleteria/shared';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadPaths } from '../src/modules/demo/seed/assets';
import { buildDemo } from '../src/modules/demo/seed/build';
import { writeDemo } from '../src/modules/demo/seed/insert';

/**
 * Loads the demo data (SPEC §10) in an empty database. With data in it, it stops: SEED_RESET=true
 * deletes everything and starts again. Vehicle photos need R2, so only the API's reset loads them.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL to run the seed.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    if ((await prisma.user.count()) > 0 && process.env.SEED_RESET !== 'true') {
      console.log(
        'Seed: the database already has data. Run it with SEED_RESET=true to delete everything and load the demo again.',
      );
      return;
    }
    const started = Date.now();
    const data = buildDemo({
      now: new Date(),
      passwordHash: await hash(DEMO_PASSWORD),
      paths: loadPaths(),
    });
    await writeDemo(prisma, data);
    const sales = await prisma.purchase.count();
    console.log(
      `Seed: ${data.branches.length} branches, ${data.lines.length} lines, ${data.vehicles.length} vehicles, ${data.driverProfiles.length} drivers, ${data.trips.length} trips and ${sales} purchases in ${Math.round((Date.now() - started) / 1000)} s.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
