import 'dotenv/config';
import { execSync } from 'node:child_process';

/** Applies migrations to the test database before the e2e suites run. */
export default function setup(): void {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('Set DATABASE_URL_TEST to run the e2e tests.');
  if (!/_test\b/.test(url)) throw new Error('DATABASE_URL_TEST must point to a *_test database.');
  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
