# Sistema de Boletería

Plataforma de venta de pasajes para una empresa de colectivos de media y larga distancia: administración de la red, venta online con selección de asiento y pago con Mercado Pago, venta en ventanilla, embarque con QR desde una app para el conductor que funciona sin señal, seguimiento del viaje en tiempo real, reportes y auditoría.

**Demo:** [boleteria.alexis-cruz.website](https://boleteria.alexis-cruz.website) (usuarios demo más abajo)

**Video:** _próximamente_

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/seats-dark.png">
  <img alt="Elección de tramo y asiento: el recorrido con sus paradas y horarios, el plano del colectivo y el resumen de la compra" src=".github/readme/seats-light.png">
</picture>

## Qué hace

| Rol                | Qué puede hacer                                                                                                                                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pasajero**       | Buscar viajes entre dos paradas cualesquiera del recorrido, elegir tramo y asiento en el plano, cargar los pasajeros y pagar con Mercado Pago. Recibe el boleto con QR por email y lo ve en el teléfono, también sin conexión. Puede cancelar dentro de la política de reintegros. |
| **Vendedor**       | Vender en ventanilla (efectivo o posnet) y consultar las compras de su sucursal.                                                                                                                                                                                                   |
| **Operaciones**    | Administrar la red (paradas en un mapa, líneas, recorridos y tarifas por tramo), la flota (planos de asientos y vehículos), los horarios y la generación de viajes; asignar vehículo y conductor, cancelar viajes con reintegro automático y seguir cada viaje en vivo.            |
| **Conductor**      | App instalable (PWA) con sus viajes del día, pasajeros por parada, escáner de QR, "Llegué a" y "Salir de" cada parada e incidencias con fotos. Sin señal, todo se guarda en una cola y se envía en orden al volver la conexión.                                                    |
| **Administración** | Todo lo anterior, más el tablero, los reportes (ventas, ocupación por tramo y puntualidad, con exportación a CSV), los usuarios, la configuración de la empresa y la auditoría de cada acción sensible.                                                                            |

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/results-dark.png">
        <img alt="Resultados de búsqueda con los viajes del día, el horario del tramo, los asientos libres y el precio" src=".github/readme/results-light.png">
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/dashboard-dark.png">
        <img alt="Tablero del backoffice con las ventas, la ocupación y las salidas del día, y el gráfico de ventas de la semana" src=".github/readme/dashboard-light.png">
      </picture>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/line-map-dark.png">
        <img alt="Detalle de una línea con el mapa del recorrido y las paradas numeradas en orden" src=".github/readme/line-map-light.png">
      </picture>
    </td>
  </tr>
</table>

Las capturas siguen el tema de tu GitHub: la interfaz tiene modo claro y oscuro (con el del sistema por defecto). Están todas en [.github/readme](.github/readme) y se regeneran con `node apps/web/scripts/readme-screenshots.mjs`.

## Arquitectura

```mermaid
flowchart LR
  subgraph clientes[Clientes]
    pasajero[Pasajero<br/>sitio público]
    backoffice[Backoffice<br/>/admin]
    conductor[Conductor<br/>PWA /driver]
  end

  subgraph vps[VPS · red Docker portfolio]
    caddy[Caddy<br/>HTTPS]
    web[Next.js 16<br/>web]
    api[NestJS 11<br/>API REST + Socket.IO<br/>jobs con cron]
    db[(PostgreSQL 17)]
  end

  r2[(Cloudflare R2<br/>fotos, PDFs, backups)]
  mp[Mercado Pago]
  resend[Resend<br/>emails]

  pasajero & backoffice & conductor --> caddy
  caddy -- "/" --> web
  caddy -- "/api, /socket.io" --> api
  web -- "rewrites /api" --> api
  api -- Prisma 7 --> db
  api -- URLs prefirmadas --> r2
  pasajero & backoffice & conductor -. "subida directa" .-> r2
  api -- "órdenes y reintegros" --> mp
  mp -. webhook .-> api
  api --> resend
  conductor -. "service worker,<br/>IndexedDB y cola offline" .-> conductor
```

- **Una sola fuente de verdad para la validación:** los schemas Zod de `packages/shared` validan los DTO de la API (nestjs-zod) y los formularios de la web (React Hook Form). Los tipos de las respuestas salen del mismo paquete.
- **Venta sin doble reserva:** cada boleto ocupa un rango de paradas (`segment int4range`). Un `EXCLUDE USING gist` en PostgreSQL impide que dos boletos activos del mismo asiento se pisen en un tramo, así que dos ventas simultáneas nunca pueden quedarse con el mismo asiento, sea online o en ventanilla. Los asientos se reservan por unos minutos y un job libera los vencidos.
- **Tiempo real:** el seguimiento del viaje en el backoffice se actualiza por Socket.IO, en una sala por viaje: llegadas y salidas de cada parada, embarques e incidencias que reporta el conductor.
- **Pagos:** checkout de Mercado Pago, con webhook y un job de conciliación por si el webhook no llega. Sin credenciales, la API usa un simulador local, y así la demo se puede pagar de punta a punta.
- **Auditoría:** cada acción sensible deja un registro con quién, qué cambió (diff) y una foto del contexto, escrito en la misma transacción que el cambio.
- **Archivos:** fotos de vehículos e incidencias y PDFs de boletos en R2, siempre por URLs prefirmadas y con claves que no usan el nombre original.

## Modelo de datos

Las entidades principales (hay más: tokens, archivos, planos y sus asientos, escaneos, adjuntos de incidencias).

```mermaid
erDiagram
  LINE ||--|{ ROUTE : "ida y vuelta"
  ROUTE ||--|{ ROUTE_STOP : "paradas en orden"
  STOP ||--o{ ROUTE_STOP : ""
  TERMINAL |o--o| STOP : ""
  ROUTE ||--o{ SCHEDULE : ""
  SCHEDULE |o--o{ TRIP : genera
  ROUTE ||--o{ TRIP : ""
  VEHICLE |o--o{ TRIP : ""
  SEAT_LAYOUT ||--o{ VEHICLE : ""
  USER |o--o{ TRIP : conduce
  TRIP ||--o{ TICKET : ""
  TRIP ||--o{ TRIP_STOP_EVENT : "llegadas y salidas"
  TRIP ||--o{ INCIDENT : ""
  PURCHASE ||--|{ TICKET : ""
  PURCHASE ||--o{ PAYMENT : ""
  PURCHASE ||--o{ REFUND : ""
  PAYMENT ||--o{ REFUND : ""
  USER |o--o{ PURCHASE : compra
  BRANCH |o--o{ PURCHASE : "vende en ventanilla"
  USER |o--o{ AUDIT_LOG : ""

  ROUTE_STOP {
    smallint stop_order
    int minutes_from_start
    decimal fare_from_start
  }
  TRIP {
    date service_date
    timestamptz departure_at
    trip_status status
  }
  TICKET {
    int seat_number
    int4range segment "EXCLUDE: sin doble reserva"
    ticket_status status
    boarding_status boarding_status
  }
  PURCHASE {
    varchar code "BL-XXXXXX"
    sale_channel channel
    purchase_status status
    decimal total
  }
  AUDIT_LOG {
    varchar action
    jsonb diff
    jsonb meta
  }
```

## App del conductor (PWA)

<table>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-today-dark.png">
        <img alt="Viajes del día del conductor, con el próximo destacado" src=".github/readme/driver-today-light.png">
      </picture>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-trip-dark.png">
        <img alt="Control del viaje: la parada actual, quiénes suben y bajan, y el botón para iniciar el viaje" src=".github/readme/driver-trip-light.png">
      </picture>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-passengers-dark.png">
        <img alt="Pasajeros de la parada con el botón Subió en cada uno" src=".github/readme/driver-passengers-light.png">
      </picture>
    </td>
  </tr>
</table>

- **Instalable:** manifiesto propio (`/driver.webmanifest`) e íconos. Desde Chrome en Android, "Agregar a la pantalla principal" la abre a pantalla completa en `/driver`.
- **Sin señal:**
  - Un service worker guarda la app, y los datos del viaje (pasajeros, recorrido e incidencias) quedan en IndexedDB.
  - El escaneo valida el QR contra la lista guardada y avisa "Verificado sin conexión".
  - Embarques, "Llegué a", "Salir de", inicio, fin e incidencias con fotos se aplican al instante y van a una cola. Una franja avisa "Sin conexión. N acciones en cola".
- **Al volver la señal:**
  - La cola se envía en orden y cada acción conserva la hora en que ocurrió.
  - Los errores de red se reintentan con espera creciente. Si la API rechaza una acción (por ejemplo, porque otro dispositivo ya cambió el viaje), queda a la vista como conflicto.
- **El pasajero también:** el boleto con QR se guarda en el teléfono cada vez que se abre y se puede mostrar sin conexión.

Para probarla con el seed: el viaje de hoy de `conductor@demo.com` sale unos 45 minutos después de correr `pnpm db:seed` y tiene pasajeros vendidos. El embarque abre 2 horas antes de la salida y cierra 2 horas después de la llegada. Sin cámara, en **Escanear → Ingresar el código a mano** se escribe el código del boleto (por ejemplo `TK-4Q8Z2M`) o se pega el enlace de verificación del QR (`/verificar/…`). Para ver la cola, cortá la red desde las DevTools (Network → Offline).

## Stack

| Capa      | Tecnología                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------- |
| Web       | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, TanStack Query, Leaflet, Recharts |
| API       | NestJS 11, Prisma 7 (PostgreSQL 17), nestjs-zod, Socket.IO, pino, Swagger                       |
| Offline   | Service worker propio, IndexedDB (`idb-keyval`), persistencia de TanStack Query                 |
| Servicios | Mercado Pago, Resend, Cloudflare R2 (API compatible con S3, URLs prefirmadas)                   |
| Tests     | Vitest, Supertest, Testing Library, Playwright, axe-core                                        |
| Infra     | Docker, Caddy, GitHub Actions, VPS compartida                                                   |

## Estructura

```
apps/
  api/        NestJS: auth, red, flota, horarios y viajes, venta y pagos, embarque, control
              del viaje, reportes, auditoría, archivos (R2) y tiempo real
    scripts/  explain.ts: EXPLAIN ANALYZE de las consultas calientes
  web/        Next.js: sitio público, backoffice /admin y app del conductor /driver
    public/   service worker y manifiesto de la PWA
    e2e/      Playwright: compra, backoffice, conductor, offline, mapas, temas y accesibilidad
packages/
  shared/     schemas Zod, tipos y reglas compartidas (tramos, veredictos de embarque, offline)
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
pnpm db:seed        # red, flota, 30 días de viajes, ventas, historia para reportes y usuarios demo
pnpm dev            # web en http://localhost:3001, API en http://localhost:4001
```

- Swagger: http://localhost:4001/api/docs
- Healthcheck: http://localhost:4001/api/v1/health

Sin credenciales externas todo funciona en local:

- Sin `MP_ACCESS_TOKEN`, el pago pasa por un simulador de Mercado Pago.
- Sin `RESEND_API_KEY`, los emails se escriben en el log de la API con su enlace.
- Sin R2, las subidas de archivos responden 503, pero el resto funciona.

El service worker solo se registra en el build de producción (`pnpm build` y después `pnpm --filter @boleteria/web start`). En `pnpm dev` la cola offline funciona igual, pero las páginas no quedan guardadas.

Los puertos (5433, 3001, 4001) no chocan con los otros proyectos del portfolio, así que pueden correr a la vez.

## Usuarios demo

Todos con la contraseña `demo1234` (los crea `pnpm db:seed`):

| Email                | Rol           | Entra a                                                       |
| -------------------- | ------------- | ------------------------------------------------------------- |
| `admin@demo.com`     | Administrador | `/admin`, todo, incluidos reportes, usuarios y auditoría      |
| `operador@demo.com`  | Operaciones   | `/admin`: red, flota, horarios, viajes, compras e incidencias |
| `vendedor@demo.com`  | Vendedor      | `/admin`: ventanilla y compras de su sucursal                 |
| `conductor@demo.com` | Conductor     | `/driver`: sus viajes, pasajeros por parada y escáner         |
| `cliente@demo.com`   | Cliente       | Mis compras                                                   |

## Scripts

| Script                                               | Qué hace                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                                           | API y web en modo desarrollo                               |
| `pnpm build`                                         | Build de todos los paquetes                                |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Calidad                                                    |
| `pnpm test`                                          | Tests unitarios (Vitest)                                   |
| `pnpm test:e2e`                                      | e2e de la API contra `boleteria_test`                      |
| `pnpm test:e2e:web`                                  | e2e del navegador (Playwright, usa el Chrome instalado)    |
| `pnpm db:up` / `pnpm db:migrate` / `pnpm db:seed`    | Base de datos local                                        |
| `pnpm --filter @boleteria/api explain`               | `EXPLAIN ANALYZE` de las consultas calientes sobre el seed |

## Calidad

- **Tests:**
  - Unitarios de las reglas de negocio (tramos, precios, veredictos de embarque, cola offline, catálogo de auditoría).
  - e2e de la API contra una base de test real, incluidas 20 reservas simultáneas del mismo asiento (se vende una sola).
  - Playwright de los flujos completos: compra con pago, ventanilla, conductor con y sin señal, backoffice y mapas.
- **Accesibilidad:** `e2e/a11y.spec.ts` recorre con axe las pantallas clave de cada superficie, en claro y oscuro, sin violaciones serias de WCAG 2.1 AA. También exige el salto al contenido, el foco en `main` y un `h1` por pantalla.
- **Performance:** los índices salen de `EXPLAIN ANALYZE` de las consultas reales. Hay índices parciales para los boletos activos y las reservas, trigramas para buscar paradas y GiST para las reglas de no superposición.
- **CI:** GitHub Actions corre lint, typecheck, tests, e2e de la API y Playwright en cada PR.

## Despliegue

Docker en una VPS compartida con los otros proyectos, detrás de Caddy, en `boleteria.alexis-cruz.website`. Cada push a `main` con CI en verde se despliega por SSH: migraciones, imágenes nuevas y backups diarios de la base a R2. Detalle en [deploy/README.md](deploy/README.md).
