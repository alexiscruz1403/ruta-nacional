# Sistema de Boletería

Plataforma de venta de pasajes para una empresa de colectivos de media y larga distancia: administración de la red, venta online con selección de asiento y pago con Mercado Pago, embarque con QR y seguimiento del viaje en tiempo real.

> Estado: **Etapa 0 (setup)**. Monorepo, API con healthcheck, web placeholder, CI y deploy listos. Las funcionalidades llegan etapa por etapa.

## Stack

| Capa     | Tecnología                                                        |
| -------- | ----------------------------------------------------------------- |
| Web      | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query |
| API      | NestJS 11, Prisma 7 (PostgreSQL 17), nestjs-zod, pino, Swagger    |
| Archivos | Cloudflare R2 (API compatible con S3, URLs prefirmadas)           |
| Tests    | Vitest, Supertest, Testing Library, Playwright                    |
| Infra    | Docker, Caddy, GitHub Actions, VPS compartida                     |

## Estructura

```
apps/
  api/        NestJS: config validada, filtro de errores, health, storage (R2)
  web/        Next.js: diseño "Ruta Nacional"
packages/
  shared/     tipos y schemas Zod compartidos
  config/     tsconfig base y ESLint
deploy/       docker compose, Caddy y scripts de la VPS
```

## Cómo correrlo

Requisitos: Node 22, pnpm 9 y Docker.

```bash
pnpm install
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm db:up          # PostgreSQL en 127.0.0.1:5433 (bases boleteria_dev y boleteria_test)
pnpm db:migrate
pnpm dev            # web en http://localhost:3001, API en http://localhost:4001
```

- Swagger: http://localhost:4001/api/docs
- Healthcheck: http://localhost:4001/api/v1/health

Los puertos (5433, 3001, 4001) no chocan con los otros proyectos del portfolio, así que pueden correr a la vez.

## Scripts

| Script                                               | Qué hace                                                |
| ---------------------------------------------------- | ------------------------------------------------------- |
| `pnpm dev`                                           | API y web en modo desarrollo                            |
| `pnpm build`                                         | Build de todos los paquetes                             |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Calidad                                                 |
| `pnpm test`                                          | Tests unitarios (Vitest)                                |
| `pnpm test:e2e`                                      | e2e de la API contra `boleteria_test`                   |
| `pnpm test:e2e:web`                                  | e2e del navegador (Playwright, usa el Chrome instalado) |
| `pnpm db:up` / `pnpm db:migrate` / `pnpm db:seed`    | Base de datos local                                     |

## Despliegue

Docker en una VPS compartida con los otros proyectos, detrás de Caddy, en `boleteria.alexis-cruz.website`. Cada push a `main` con CI en verde se despliega por SSH. Detalle en [deploy/README.md](deploy/README.md).
