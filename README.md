# Ruta Nacional

Ticketing platform for a medium and long distance bus company: online sales with seat selection, a box office, a back office for the network and the fleet, a driver app that boards passengers by QR without a signal, live trip tracking, reports and an audit log. The interface is in Spanish, for passengers in Argentina.

**Demo:** [rutanacional.alexis-cruz.website](https://rutanacional.alexis-cruz.website) (in **Ingresar**, the "Entrar como..." buttons open each role with one click)

![Demo of a ticket: the passenger searches, picks a seat, pays and gets a QR; the driver checks it and the back office sees the passenger on board](.github/media/demo.gif)

One ticket across three screens: the passenger searches for a trip, picks a seat, pays and gets a QR; the driver checks the ticket and marks the passenger on board; and the back office sees it happen without reloading the page.

## Stack

| Layer     | Technology                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------- |
| Web       | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query, React Hook Form, Leaflet, Recharts |
| API       | NestJS 11, Prisma 7 (PostgreSQL 17), Redis 7 (ioredis), nestjs-zod, Swagger, pino                     |
| Real time | Socket.IO                                                                                             |
| Offline   | Custom service worker, IndexedDB (`idb-keyval`), TanStack Query persistence                           |
| Storage   | Cloudflare R2 (S3-compatible API, presigned URLs)                                                     |
| Services  | Mercado Pago (payments), Resend (email), OSRM on OpenStreetMap (routes along the roads)               |
| Tests     | Vitest, Supertest, Testing Library, Playwright, axe-core                                              |
| Tooling   | Strict TypeScript, pnpm workspaces, Turborepo, ESLint, Prettier                                       |
| Infra     | Docker, Caddy, GitHub Actions, shared VPS                                                             |

## Features

- **Search and purchase:** trips between any two stops of a route, with a seat map per segment. Seats are held for a few minutes while the buyer enters the passengers and pays with Mercado Pago.
- **Tickets** with a QR, sent by email and kept on the phone, so they also open without a connection. Purchases can be cancelled within the refund policy.
- **Box office:** sellers sell at the counter, in cash or by card terminal, and look up the purchases of their branch.
- **Network:** stops on a map, lines, routes drawn along the real roads and fares per segment.
- **Fleet and schedules:** seat layouts, vehicles, schedules that generate the trips, and vehicle and driver assignment that rejects overlaps.
- **Trip operations:** live tracking of each trip, incidents, and cancellation with automatic refunds.
- **Driver app:** trips of the day, passengers per stop, QR scanner, arrival and departure at each stop, and incidents with photos. It keeps working without a signal.
- **Administration:** dashboard, reports (sales, occupancy per segment and punctuality, with CSV export), users, company settings and an audit log of every sensitive action.
- **Light and dark mode**, following the system by default.

### Gallery

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/results-dark.png">
        <img alt="Search results with the trips of the day, their times, free seats and price" src=".github/readme/results-light.png">
      </picture>
      <p align="center">Search results</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/seats-dark.png">
        <img alt="Segment and seat selection: the route with its stops, the seat map and the purchase summary" src=".github/readme/seats-light.png">
      </picture>
      <p align="center">Segment and seat</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/dashboard-dark.png">
        <img alt="Dashboard with the sales, occupancy and departures of the day, and the sales of the week" src=".github/readme/dashboard-light.png">
      </picture>
      <p align="center">Dashboard</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/trip-live-dark.png">
        <img alt="Live tracking of a trip: scheduled and actual times at each stop, and its passengers" src=".github/readme/trip-live-light.png">
      </picture>
      <p align="center">Live trip tracking</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/line-map-dark.png">
        <img alt="Line detail with the route on the map, following the roads between numbered stops" src=".github/readme/line-map-light.png">
      </picture>
      <p align="center">Line and route</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/route-path-editor-dark.png">
        <img alt="Route path editor with a leg selected and its waypoints ready to drag" src=".github/readme/route-path-editor-light.png">
      </picture>
      <p align="center">Route path editor</p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/ticket-dark.png">
        <img width="250" alt="Ticket on a phone with its QR, code, seat and passenger" src=".github/readme/ticket-light.png">
      </picture>
      <p align="center">Ticket</p>
    </td>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-today-dark.png">
        <img width="250" alt="Driver app: the trips of the day, with the next one highlighted" src=".github/readme/driver-today-light.png">
      </picture>
      <p align="center">Driver: today</p>
    </td>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-install-dark.png">
        <img width="250" alt="Card that offers to install the driver app" src=".github/readme/driver-install-light.png">
      </picture>
      <p align="center">Driver: installation</p>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-trip-dark.png">
        <img width="250" alt="Driver app: the current stop, who gets on and off, and the next action of the trip" src=".github/readme/driver-trip-light.png">
      </picture>
      <p align="center">Driver: trip control</p>
    </td>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-passengers-dark.png">
        <img width="250" alt="Driver app: the passengers of a stop, each with a button to mark them on board" src=".github/readme/driver-passengers-light.png">
      </picture>
      <p align="center">Driver: passengers</p>
    </td>
    <td></td>
  </tr>
</table>

The screenshots follow your GitHub theme. They are regenerated, like the GIF, with [`readme-screenshots.mjs`](apps/web/scripts/readme-screenshots.mjs).

## Architecture

```mermaid
flowchart LR
  subgraph clients[Clients]
    passenger[Passenger<br/>public site]
    backoffice[Back office<br/>/admin]
    driver[Driver<br/>PWA /driver]
  end

  subgraph vps["VPS (Docker)"]
    caddy[Caddy<br/>HTTPS]
    web[Next.js 16<br/>web]
    api[NestJS 11<br/>REST API + Socket.IO<br/>cron jobs]
    db[(PostgreSQL 17)]
    redis[(Redis 7<br/>read cache)]
  end

  r2[(Cloudflare R2<br/>photos, PDFs, backups)]
  mp[Mercado Pago]
  resend[Resend<br/>email]
  osrm[OSRM<br/>OpenStreetMap]

  passenger & backoffice & driver --> caddy
  caddy -- "/" --> web
  caddy -- "/api, /socket.io" --> api
  web -- "server-side calls" --> api
  api -- Prisma 7 --> db
  api -- "optional cache" --> redis
  api -- "presigned URLs" --> r2
  passenger & backoffice & driver -. "direct upload and download" .-> r2
  api -- "orders and refunds" --> mp
  mp -. webhook .-> api
  api --> resend
  api -- "routes along the roads" --> osrm
  driver -. "service worker,<br/>IndexedDB and offline queue" .-> driver
```

- **One source of truth:** the Zod schemas in `packages/shared` validate the API DTOs and the web forms. Response types and shared rules come from the same package.
- **No double booking:** each ticket takes a range of stops (`segment int4range`), and PostgreSQL rejects two active tickets for the same seat that overlap on any leg. Two simultaneous sales can never get the same seat, online or at the counter. A job releases expired holds every minute.
- **Payments:** Mercado Pago checkout with a webhook, plus a job that reconciles payments in case the webhook never arrives.
- **Audit log:** each sensitive action records who did it, what changed (diff) and its context, in the same transaction as the change.
- **Routes along the roads:** the waypoints between each pair of consecutive stops only draw the path. "Trazar por rutas" gets them from OSRM, simplified to 30 m, and they can be adjusted by hand on the map. They are saved per pair of stops, so reordering or adding stops keeps the legs that still exist.
- **Sessions:** a 15-minute JWT access token and an opaque refresh token in an `httpOnly` cookie, stored as a hash and **rotated** on every use. Reusing a rotated token closes that session everywhere it was copied.
- **Private by default:** global guards require a session and check roles; public endpoints are marked one by one.
- **Hardening:** rate limiting (stricter on login, seat holds and payments), Helmet, restricted CORS, presigned file URLs that never use the original name, and a single error format, `{ statusCode, error, message, details? }`.

## Data model

The main entities. There are also tables for tokens, files, seat layout details, driver profiles, ticket scans, incident attachments and company settings.

```mermaid
erDiagram
  LINE ||--|{ ROUTE : "outbound and return"
  ROUTE ||--|{ ROUTE_STOP : "stops in order"
  ROUTE ||--o{ ROUTE_LEG : "path per leg"
  STOP ||--o{ ROUTE_STOP : ""
  TERMINAL |o--o| STOP : ""
  ROUTE ||--o{ SCHEDULE : ""
  SCHEDULE |o--o{ TRIP : generates
  ROUTE ||--o{ TRIP : ""
  VEHICLE |o--o{ TRIP : ""
  SEAT_LAYOUT ||--o{ VEHICLE : ""
  USER |o--o{ TRIP : drives
  TRIP ||--o{ TICKET : ""
  TRIP ||--o{ TRIP_STOP_EVENT : "arrivals and departures"
  TRIP ||--o{ INCIDENT : ""
  PURCHASE ||--|{ TICKET : ""
  PURCHASE ||--o{ PAYMENT : ""
  PURCHASE ||--o{ REFUND : ""
  PAYMENT ||--o{ REFUND : ""
  USER |o--o{ PURCHASE : buys
  BRANCH |o--o{ PURCHASE : "sells at the counter"
  USER |o--o{ AUDIT_LOG : ""

  ROUTE_STOP {
    smallint stop_order
    int minutes_from_start
    decimal fare_from_start
  }
  ROUTE_LEG {
    uuid from_stop_id
    uuid to_stop_id
    jsonb points "waypoints"
    RoutePathSource source "AUTO or MANUAL"
  }
  TRIP {
    date service_date
    timestamptz departure_at
    trip_status status
  }
  TICKET {
    int seat_number
    int4range segment "EXCLUDE: no double booking"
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

PostgreSQL enforces the rules that matter, not only the API:

- An exclusion constraint rejects two held or confirmed tickets for the same seat on overlapping segments of a trip.
- Two more keep a vehicle or a driver from having two trips at the same time.
- `CHECK` constraints reject negative prices and totals, refunds above the ticket price, and segments that end before they start.
- Partial indexes cover the hot queries: active tickets, holds about to expire, scheduled trips and open incidents.

## Structure

```
apps/
  api/          NestJS: auth, network, fleet, schedules and trips, sales and payments, boarding,
                trip control, reports, audit, files, real time and live demo
    prisma/     schema, migrations and seed
    scripts/    EXPLAIN ANALYZE of the hot queries, and the demo route paths
    assets/     demo route paths and bus photos
    test/       API e2e tests
  web/          Next.js: public site, back office (/admin) and driver app (/driver)
    public/     service worker, manifests and icons of the installable apps
    e2e/        Playwright: purchase, back office, driver, offline, installation, maps and accessibility
    scripts/    generates the images in this README and the app icons
packages/
  shared/       Zod schemas, types and shared rules (segments, boarding, offline, real time)
  config/       shared tsconfig and ESLint
deploy/         Docker Compose for the VPS, Caddy, deploy and backup scripts
Dockerfile      production images: api, migrate and web
```

## Installable apps (PWA)

The public site and each staff role have their own app, with its name, icon and home screen:

| App            | For            | Opens at            | Manifest                |
| -------------- | -------------- | ------------------- | ----------------------- |
| Ruta Nacional  | Passengers     | `/`                 | `/app.webmanifest`      |
| Administración | Administrators | `/admin`            | `/admin.webmanifest`    |
| Operaciones    | Operators      | `/admin`            | `/operator.webmanifest` |
| Ventanilla     | Sellers        | `/admin/ventanilla` | `/seller.webmanifest`   |
| Conductor      | Drivers        | `/driver`           | `/driver.webmanifest`   |

- A banner on the first screen of each app offers to install it. **Instalar** opens the browser dialog; **Ahora no** hides the banner for 7 days in that app.
- An **Instalar la app** button is always at hand: in the footer of the public site, the back office menu and the driver app header.
- On iPhone, where a website cannot open the installation, the banner explains the steps: Compartir, then "Agregar a inicio".
- The back office picks the app from the role of the session. Installing it grants no permissions: the API still controls access.
- The banner needs a browser that allows installing (Chrome, Edge and others based on Chromium). The apps share a domain, so with one installed the browser may not offer another on the same device.

## Offline

|                                 | Without a connection                                                                              | When it returns                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Driver**                      | Keeps working: boards passengers, controls the trip and reports incidents                         | The queue is sent on its own, in order                    |
| **Public site and back office** | Read only: screens already seen open with the last copy, and buttons that change data are blocked | The session is confirmed and the data on screen refreshes |

- **Connectivity:** a strip shows "Sin conexión" and then "Conexión recuperada". A network without internet also counts as offline: the app keeps checking until the API answers.
- **Driver scans:** the QR is checked against the saved passenger list and the result says "Verificado sin conexión" (checked offline).
- **Driver queue:** boardings, arrivals, departures and incidents with photos apply at once and keep the time they really happened. Network errors are retried with increasing waits. If the API rejects an action, it stays in view as a conflict.
- **Sales never wait in a queue:** searching, choosing seats and paying always need a connection. What was typed in an open form is kept.
- **Tickets:** passengers can open Mis compras and their QR tickets after opening the purchase once.
- **Saved data** stays in IndexedDB for up to 24 hours for staff and 7 days for passengers, and is deleted on sign-out.
- The service worker (`public/sw.js`) only registers in the production build.

## Realtime

Socket.IO on the `/rt` namespace (path `/socket.io`, same origin as the web). Each trip has two rooms, joined with `trip:join`:

| Room                 | Who joins                                                     | Receives                                               |
| -------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| `trip:{id}`          | Anyone looking at the seat map                                | `seat.held`, `seat.sold`, `seat.released`              |
| `trip-tracking:{id}` | Administrators, operators and the assigned driver, with a JWT | `trip.status`, `passenger.boarded`, `incident.created` |

- The seat map shows the holds and sales of other buyers as they happen, and the trip page follows each stop, boarding and incident.
- Services publish on an internal event bus and only the gateway knows about sockets.
- The web uses events to invalidate TanStack Query data. After a reconnection, or when the session changes, it joins its rooms again.
- Lists such as trips, purchases and incidents do not use sockets: they refresh every 30 seconds.

## Cache

Redis keeps for a short time what is read often and changes little:

| Data                                        | Kept for  |
| ------------------------------------------- | --------- |
| Company data, stops, lines and seat layouts | 5 minutes |
| Reports                                     | 1 minute  |
| OSRM paths between two points               | 7 days    |

- Every write invalidates its group after the transaction commits.
- Free seats, search prices, holds, purchases, trips and the dashboard are never cached.
- It is optional: without `REDIS_URL`, or if Redis goes down, the API reads from PostgreSQL. `/api/v1/health` reports it in `cache` (`ok`, `down` or `off`).

## Live demo

With `DEMO_MODE=true` in the API (off by default), the demo runs like a working company:

- **Simulation:** every 15 seconds, buyers, sellers, drivers and operators do what is due: online and counter sales, boardings, arrivals and departures, delays and incidents, different every day. It uses the same services as a real user, but never calls Mercado Pago or sends email.
- **When someone signs in, the simulation leaves that user alone**, and only that one. It takes over again on sign-out or after 30 minutes without activity. Administrators pause nothing.
- **Daily reset:** at midnight in Argentina **all data and files** are deleted and loaded again. If the API was off at that time, it does it on starting.

> `DEMO_MODE=true` empties the database the API points to the first time it starts. Do not turn it on over data you want to keep.

## Local setup

Requirements: Node 22, pnpm 9 (`corepack enable`) and Docker.

```bash
git clone https://github.com/alexiscruz1403/ruta-nacional.git
cd ruta-nacional
pnpm install
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm db:up          # PostgreSQL (boleteria_dev and boleteria_test) and Redis in Docker
pnpm db:migrate     # applies the migrations
pnpm db:seed        # national network, fleet, 30 days of trips, 7 days of history and demo users
pnpm dev            # web on http://localhost:3001, API on http://localhost:4001
```

- Swagger: http://localhost:4001/api/docs
- Healthcheck: http://localhost:4001/api/v1/health
- The ports (5433, 6381, 3001 and 4001) do not clash with the other portfolio projects.

Everything runs locally without external credentials:

| Without           | What happens                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `MP_ACCESS_TOKEN` | Payments go through a local simulator. In production, online payment is disabled instead |
| `RESEND_API_KEY`  | Emails are written to the API log with their link                                        |
| `R2_*`            | File uploads answer 503; everything else works                                           |
| `REDIS_URL`       | The API always reads from PostgreSQL                                                     |
| `OSRM_URL`        | "Trazar por rutas" uses the public OSRM demo server; paths can also be drawn by hand     |

The seed loads a whole company: a terminal and a branch per province, 20 lines with their routes, the vehicles and drivers to cover every trip, and a week of sales, boardings, delays, incidents and audit log. With data already in the database it does nothing; `SEED_RESET=true` deletes everything and loads it again. If the API is running meanwhile, public data can take up to 5 minutes to change. Bus photos need R2 and are only loaded by the daily reset (their authors are in [`CREDITS.md`](apps/api/assets/demo/vehicles/CREDITS.md)).

To try the driver app:

- `conductor@demo.com` drives line L5 (Buenos Aires to La Plata) back and forth all day, so there is always a trip on its way or about to leave.
- Boarding opens 2 hours before departure and closes 2 hours after arrival.
- Without a camera, use **Escanear**, then **Ingresar el código a mano**, and type the ticket code (such as `TK-4Q8Z2M`) or paste the QR link.
- To see the queue, turn the network off in DevTools (Network, Offline). To reload pages offline, use the production build: `pnpm build`, then `pnpm --filter @boleteria/api start` and `pnpm --filter @boleteria/web start`.

## Demo users

The login has one "Entrar como..." button per role. To sign in by hand, they all share the password `demo1234`.

| Role          | Email                | Opens at                                                            |
| ------------- | -------------------- | ------------------------------------------------------------------- |
| Administrator | `admin@demo.com`     | `/admin`, with everything                                           |
| Operator      | `operador@demo.com`  | `/admin`: network, fleet, schedules, trips, purchases and incidents |
| Seller        | `vendedor@demo.com`  | `/admin`: box office and the purchases of the branch                |
| Driver        | `conductor@demo.com` | `/driver`                                                           |
| Customer      | `cliente@demo.com`   | Mis compras                                                         |

Each branch also has its own operator and seller, such as `operador.cordoba@demo.com` and `vendedor.cordoba@demo.com`.

## Scripts

| Command                                | What it does                                       |
| -------------------------------------- | -------------------------------------------------- |
| `pnpm dev`                             | Runs API and web in development mode               |
| `pnpm build`                           | Production build                                   |
| `pnpm lint` / `pnpm typecheck`         | ESLint and TypeScript across the monorepo          |
| `pnpm format` / `pnpm format:check`    | Formats or checks with Prettier                    |
| `pnpm test`                            | Unit tests                                         |
| `pnpm test:e2e`                        | API e2e tests against `boleteria_test`             |
| `pnpm test:e2e:web`                    | Browser e2e tests (API on port 4101, web on 3101)  |
| `pnpm db:up`                           | Starts PostgreSQL and Redis in Docker              |
| `pnpm db:migrate` / `pnpm db:seed`     | Migrations and demo data                           |
| `pnpm --filter @boleteria/api explain` | `EXPLAIN ANALYZE` of the hot queries over the seed |

## Testing and CI

- **Unit (Vitest):** business rules such as segments, prices, boarding verdicts, the offline queue, the demo simulation and the audit catalog, plus web components.
- **API e2e (Supertest):** against a real PostgreSQL database, including 20 simultaneous holds of the same seat where only one wins. The cache tests use a real Redis and are skipped without `REDIS_URL_TEST`.
- **Browser e2e (Playwright):** purchase with payment, box office, the driver with and without a signal, app installation, back office, maps and the route path editor. Tests use a fake local OSRM, never the public one.
- **Accessibility:** axe checks the key screens in light and dark, with no serious WCAG 2.1 AA violations. The tests also require a skip link, focus on `main` and one `h1` per screen.
- **CI (GitHub Actions):** every pull request and every push to `main` runs the format check, lint, typecheck, unit tests, API e2e, build and Playwright, with PostgreSQL and Redis as services.

## Deploy

Everything runs in Docker on a VPS shared with other portfolio projects, with Caddy handling HTTPS and a common PostgreSQL. Each push to `main` with green CI is deployed over SSH: new images, migrations and a final healthcheck. The database is backed up to R2 every day.

Details in [deploy/README.md](deploy/README.md) (in Spanish).
