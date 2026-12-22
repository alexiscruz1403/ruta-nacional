import 'dotenv/config';

// e2e tests always run against the test database, never the development one.
process.env.NODE_ENV = 'test';
if (process.env.DATABASE_URL_TEST) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}
// Fake R2: signing a URL makes no network call, so storage can be tested without a bucket.
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
process.env.R2_BUCKET = 'test-bucket';
process.env.R2_PUBLIC_URL = 'https://files.example.test';
process.env.R2_PREFIX = 'boleteria/';
process.env.PUBLIC_WEB_URL = 'https://boleteria.example.test';
// Mercado Pago: never the real API in tests. Without a token the simulator answers.
process.env.MP_ACCESS_TOKEN = '';
process.env.MP_WEBHOOK_SECRET = 'test-webhook-secret';
// No cache: the suites write with Prisma directly. cache.e2e-spec turns it on (REDIS_URL_TEST).
process.env.REDIS_URL = '';
// OSRM: a fake server started by the suites that trace routes (test/fake-osrm.ts).
process.env.OSRM_URL = 'http://127.0.0.1:4799';
