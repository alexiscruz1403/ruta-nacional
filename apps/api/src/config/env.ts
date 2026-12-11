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
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Variables de entorno inválidas:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
