# CLAUDE.md

Ruta Nacional: sistema de boletería de colectivos ([repositorio](https://github.com/alexiscruz1403/ruta-nacional)). La especificación completa está en `docs/SPEC.md` y el diseño en `docs/DESIGN.md` (los dos fuera de git).

## Comandos

- `pnpm dev`: API (4001) y web (3001).
- `pnpm test`, `pnpm test:e2e` (API contra `boleteria_test`), `pnpm test:e2e:web` (Playwright).
- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm build`.
- `pnpm db:up` (Postgres en 5433), `pnpm db:migrate`, `pnpm db:seed`.

## Convenciones

- API bajo `/api/v1`; errores con el formato `{ statusCode, error, message, details? }` (filtro global).
- Validación con schemas Zod de `packages/shared` (nestjs-zod en la API, React Hook Form en la web).
- Prisma 7 con `prisma.config.ts` y el cliente generado en `apps/api/src/generated/prisma`. Lo que Prisma no modela (extensiones, exclusion constraints, índices parciales) va en SQL dentro de las migraciones.
- Archivos siempre por `StorageService`: las claves llevan el prefijo `R2_PREFIX` y nunca usan el nombre original.
- Web: tokens de `docs/DESIGN.md` en `apps/web/src/app/globals.css`; nunca colores literales en componentes. Textos en español rioplatense con voseo.
- Comentarios de código en inglés.

## Git

- Una rama y un PR por cambio (`feat/<tema>`, `fix/<tema>`, `chore/<tema>`); varios commits por PR. Nunca commitear directo a `main`.
- Commits en inglés con Conventional Commits (commitlint lo valida).
- Sin rayas largas y sin líneas `Co-Authored-By` de Claude ni "Generated with Claude Code".
