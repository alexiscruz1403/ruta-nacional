# Sistema de Boletería

Plataforma de venta de pasajes para una empresa de colectivos de media y larga distancia: administración de la red, venta online con selección de asiento y pago con Mercado Pago, embarque con QR y seguimiento del viaje en tiempo real.

> Estado: **Etapa 1 (auth y administración base)**. Ingreso con JWT y refresh rotativo, roles, registro y recuperación de contraseña, y backoffice con empresa, usuarios, sucursales y terminales. Las demás funcionalidades llegan etapa por etapa.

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
  api/        NestJS: auth (JWT + refresh), empresa, usuarios, sucursales, terminales, archivos (R2)
  web/        Next.js: diseño "Ruta Nacional", login y backoffice /admin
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
pnpm db:seed        # empresa, sucursales, terminales y usuarios demo
pnpm dev            # web en http://localhost:3001, API en http://localhost:4001
```

- Swagger: http://localhost:4001/api/docs
- Healthcheck: http://localhost:4001/api/v1/health

Sin `RESEND_API_KEY`, los emails (confirmación de cuenta, recuperación de contraseña) se escriben en el log de la API con su enlace.

Los puertos (5433, 3001, 4001) no chocan con los otros proyectos del portfolio, así que pueden correr a la vez.

## Usuarios demo

Todos con la contraseña `demo1234` (los crea `pnpm db:seed`):

| Email                | Rol           | Entra a                                               |
| -------------------- | ------------- | ----------------------------------------------------- |
| `admin@demo.com`     | Administrador | `/admin`, todo                                        |
| `operador@demo.com`  | Operaciones   | `/admin`: red, flota, viajes y compras                |
| `vendedor@demo.com`  | Vendedor      | `/admin`: ventanilla y compras de su sucursal         |
| `conductor@demo.com` | Conductor     | `/driver`: sus viajes, pasajeros por parada y escáner |
| `cliente@demo.com`   | Cliente       | Mis compras                                           |

### App del conductor

El seed le deja a `conductor@demo.com` un viaje que sale unos 45 minutos después de correrlo, con pasajeros vendidos: el embarque abre 2 horas antes de la salida y cierra 2 horas después de la llegada. Sin cámara, el escáner acepta el contenido del QR a mano: pegá en **Escanear → Ingresar el código a mano** el enlace de verificación que guarda el QR del boleto (`/verificar/…`).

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
