import { createHash } from 'node:crypto';
import { APP_NAME } from '@boleteria/shared';
import { z } from 'zod';

/** Optional variable: an empty value counts as unset (so a .env copied from the example boots). */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4001),
  DATABASE_URL: z.url(),
  CORS_ORIGIN: z.string().default('http://localhost:3001'),
  PUBLIC_WEB_URL: z.url().default('http://localhost:3001'),
  // Read cache (optional: without it, or if it is down, everything is read from Postgres)
  REDIS_URL: optional(z.url({ protocol: /^rediss?$/ })),
  // Cloudflare R2 (optional in dev and CI: without them the storage service answers 503)
  R2_ACCOUNT_ID: optional(z.string()),
  R2_ACCESS_KEY_ID: optional(z.string()),
  R2_SECRET_ACCESS_KEY: optional(z.string()),
  R2_BUCKET: optional(z.string()),
  R2_PUBLIC_URL: optional(z.url()),
  R2_PREFIX: z
    .string()
    .regex(/^(?:[a-z0-9-]+\/)+$/, 'R2_PREFIX debe terminar en "/" (ej. boleteria/)')
    .default('boleteria/'),
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // Auth (SPEC §12): short access token in memory + rotating refresh token in an httpOnly cookie
  JWT_ACCESS_SECRET: optional(
    z.string().min(32, 'JWT_ACCESS_SECRET necesita al menos 32 caracteres'),
  ),
  JWT_ACCESS_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  // Email (Resend). Without a key the mails are written to the log (development and tests).
  RESEND_API_KEY: optional(z.string()),
  MAIL_FROM: z.string().default(`${APP_NAME} <no-reply@rutanacional.localhost>`),
  // Days ahead that the nightly job generates from the active schedules (SPEC §9, stage 3).
  TRIP_GENERATION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  // Mercado Pago (SPEC §6.4). Without a token, development and tests pay in a local simulator;
  // production answers 503 to online checkout. The webhook secret comes from MP's dashboard.
  MP_ACCESS_TOKEN: optional(z.string()),
  MP_WEBHOOK_SECRET: optional(z.string()),
  // OSRM server that traces the real path of the routes along the roads (OpenStreetMap data).
  // The public demo server is fine for a few routes; heavy use should run its own.
  OSRM_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.url().default('https://router.project-osrm.org'),
  ),
  // Public demo: simulated users work all day, and every midnight in Argentina EVERYTHING is
  // deleted (database and files) and seeded again. Never turn it on with data worth keeping.
  DEMO_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Signs ticket QRs and the purchase links of the emails. Unset, it is derived from
  // JWT_ACCESS_SECRET (rotating that one then invalidates QRs and links).
  SIGNING_SECRET: optional(z.string().min(32, 'SIGNING_SECRET necesita al menos 32 caracteres')),
});

/** Only for development and tests: production must set its own secret. */
const DEV_JWT_SECRET = 'dev-only-secret-do-not-use-in-production-0123456789';

const envWithDefaults = envSchema.transform((env, ctx) => {
  if (!env.JWT_ACCESS_SECRET && env.NODE_ENV === 'production') {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_ACCESS_SECRET'],
      message: 'JWT_ACCESS_SECRET es obligatorio en producción',
    });
    return z.NEVER;
  }
  const jwtSecret = env.JWT_ACCESS_SECRET ?? DEV_JWT_SECRET;
  return {
    ...env,
    JWT_ACCESS_SECRET: jwtSecret,
    SIGNING_SECRET:
      env.SIGNING_SECRET ?? createHash('sha256').update(`signing:${jwtSecret}`).digest('hex'),
  };
});

export type Env = z.infer<typeof envWithDefaults>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envWithDefaults.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Variables de entorno inválidas:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
