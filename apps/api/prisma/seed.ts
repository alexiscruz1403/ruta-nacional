/**
 * Demo data (SPEC §10). Idempotent: running it twice leaves the same result.
 * Stage 0 has no domain models yet, so there is nothing to seed.
 */
async function main(): Promise<void> {
  console.log('Seed: nothing to load yet.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
