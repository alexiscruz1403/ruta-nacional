import { execSync } from 'node:child_process';
import { E2E } from '../playwright.config';

/** Test database migrated and seeded before the browser tests. */
export default function globalSetup(): void {
  const env = { ...process.env, DATABASE_URL: E2E.TEST_DB };
  const run = (cmd: string) => execSync(cmd, { cwd: '../api', env, stdio: 'inherit' });
  run('pnpm exec prisma migrate deploy');
  run('pnpm exec prisma db seed');
}
