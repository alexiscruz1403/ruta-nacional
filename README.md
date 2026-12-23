# Ruta Nacional

Plataforma de venta de pasajes para una empresa de colectivos de media y larga distancia: administración de la red, venta online con selección de asiento y pago con Mercado Pago, venta en ventanilla, embarque con QR desde una app para el conductor que funciona sin señal, seguimiento del viaje en tiempo real, reportes y auditoría.

**Demo:** [rutanacional.alexis-cruz.website](https://rutanacional.alexis-cruz.website) (en **Ingresar**, los botones "Entrar como..." abren cada rol con un clic)

**Video:** _próximamente_

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/seats-dark.png">
  <img alt="Elección de tramo y asiento: el recorrido con sus paradas y horarios, el plano del colectivo y el resumen de la compra" src=".github/readme/seats-light.png">
</picture>

## Qué hace

| Rol                | Qué puede hacer                                                                                                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pasajero**       | Buscar viajes entre dos paradas cualesquiera del recorrido, elegir tramo y asiento en el plano, cargar los pasajeros y pagar con Mercado Pago. Recibe el boleto con QR por email y lo ve en el teléfono, también sin conexión. Puede cancelar dentro de la política de reintegros.                        |
| **Vendedor**       | Vender en ventanilla (efectivo o posnet) y consultar las compras de su sucursal.                                                                                                                                                                                                                          |
| **Operaciones**    | Administrar la red (paradas en un mapa, líneas, recorridos con su trazado real por las rutas y tarifas por tramo), la flota (planos de asientos y vehículos), los horarios y la generación de viajes; asignar vehículo y conductor, cancelar viajes con reintegro automático y seguir cada viaje en vivo. |
| **Conductor**      | App instalable (PWA), que ofrece instalarse desde la misma web, con sus viajes del día, pasajeros por parada, escáner de QR, "Llegué a" y "Salir de" cada parada e incidencias con fotos. Sin señal, todo se guarda en una cola y se envía en orden al volver la conexión.                                |
| **Administración** | Todo lo anterior, más el tablero, los reportes (ventas, ocupación por tramo y puntualidad, con exportación a CSV), los usuarios, la configuración de la empresa y la auditoría de cada acción sensible.                                                                                                   |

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
        <img alt="Detalle de una línea con el mapa del recorrido: la línea sigue las rutas entre las paradas numeradas en orden" src=".github/readme/line-map-light.png">
      </picture>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/route-path-editor-dark.png">
        <img alt="Editor del trazado con un tramo elegido: sus puntos de paso se pueden arrastrar, borrar o sumar sobre la línea" src=".github/readme/route-path-editor-light.png">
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
    redis[(Redis 7<br/>caché de lectura)]
  end

  r2[(Cloudflare R2<br/>fotos, PDFs, backups)]
  mp[Mercado Pago]
  resend[Resend<br/>emails]
  osrm[OSRM<br/>OpenStreetMap]

  pasajero & backoffice & conductor --> caddy
  caddy -- "/" --> web
  caddy -- "/api, /socket.io" --> api
  web -- "rewrites /api" --> api
  api -- Prisma 7 --> db
  api -- "caché opcional" --> redis
  api -- URLs prefirmadas --> r2
  pasajero & backoffice & conductor -. "subida directa" .-> r2
  api -- "órdenes y reintegros" --> mp
  mp -. webhook .-> api
  api --> resend
  api -- "trazado por rutas" --> osrm
  conductor -. "service worker,<br/>IndexedDB y cola offline" .-> conductor
```

- **Una sola fuente de verdad para la validación:** los schemas Zod de `packages/shared` validan los DTO de la API (nestjs-zod) y los formularios de la web (React Hook Form). Los tipos de las respuestas salen del mismo paquete.
- **Venta sin doble reserva:** cada boleto ocupa un rango de paradas (`segment int4range`). Un `EXCLUDE USING gist` en PostgreSQL impide que dos boletos activos del mismo asiento se pisen en un tramo, así que dos ventas simultáneas nunca pueden quedarse con el mismo asiento, sea online o en ventanilla. Los asientos se reservan por unos minutos y un job libera los vencidos.
- **Caché de lectura:** Redis guarda por poco tiempo lo público que cambia poco (paradas, líneas, datos de la empresa), los reportes y los caminos de OSRM. Cada escritura invalida su grupo después de confirmarse en la base. Los asientos libres, los precios de la búsqueda, las reservas y las compras nunca pasan por el caché. Es opcional: sin Redis, o si se cae, todo se lee de PostgreSQL.
- **Tiempo real:** el seguimiento del viaje en el backoffice se actualiza por Socket.IO, en una sala por viaje: llegadas y salidas de cada parada, embarques e incidencias que reporta el conductor.
- **Pagos:** checkout de Mercado Pago, con webhook y un job de conciliación por si el webhook no llega. Sin credenciales, la API usa un simulador local, y así la demo se puede pagar de punta a punta.
- **Auditoría:** cada acción sensible deja un registro con quién, qué cambió (diff) y una foto del contexto, escrito en la misma transacción que el cambio.
- **Trazado de los recorridos:** entre cada par de paradas seguidas se guardan puntos de paso, que no son paradas ni terminales: solo dibujan el camino real, para que el mapa no cruce campos ni ríos en línea recta. "Trazar por rutas" los calcula con OSRM (sobre OpenStreetMap), simplificados a 30 m, y en el mapa se ajustan a mano. Se guardan por par de paradas, así que reordenar o sumar paradas conserva los tramos que siguen existiendo.
- **Archivos:** fotos de vehículos e incidencias y PDFs de boletos en R2, siempre por URLs prefirmadas y con claves que no usan el nombre original.

## Modelo de datos

Las entidades principales (hay más: tokens, archivos, planos y sus asientos, escaneos, adjuntos de incidencias).

```mermaid
erDiagram
  LINE ||--|{ ROUTE : "ida y vuelta"
  ROUTE ||--|{ ROUTE_STOP : "paradas en orden"
  ROUTE ||--o{ ROUTE_LEG : "trazado por tramo"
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
  ROUTE_LEG {
    uuid from_stop_id
    uuid to_stop_id
    jsonb points "puntos de paso"
    RoutePathSource source "AUTO o MANUAL"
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

## Apps instalables (PWA)

El sitio público y cada rol interno tienen su propia app, con nombre, ícono y pantalla de inicio:

| App            | Para quién     | Se abre en          | Manifiesto              |
| -------------- | -------------- | ------------------- | ----------------------- |
| Ruta Nacional  | Pasajeros      | `/`                 | `/app.webmanifest`      |
| Administración | Administración | `/admin`            | `/admin.webmanifest`    |
| Operaciones    | Operaciones    | `/admin`            | `/operator.webmanifest` |
| Ventanilla     | Vendedor       | `/admin/ventanilla` | `/seller.webmanifest`   |
| Conductor      | Conductor      | `/driver`           | `/driver.webmanifest`   |

- Un banner ofrece instalarla en la pantalla de entrada de cada una (en el sitio público, el inicio y Mis compras). **Instalar** abre el diálogo del navegador y **Ahora no** lo oculta por 7 días en esa app.
- Además queda un botón **Instalar la app** a mano: en el pie del sitio público, en el menú del backoffice y en el cabezal del conductor.
- En iPhone, donde Safari no permite instalar desde la web, el banner explica el camino: Compartir → "Agregar a inicio".
- El backoffice elige la app según el rol de la sesión. Instalarla no da permisos: los sigue controlando la API.
- Sin señal se puede consultar lo que ya se vio (ver [Uso sin conexión](#uso-sin-conexión)). La app del conductor, además, sigue trabajando.
- El banner aparece cuando el navegador permite instalar (Chrome, Edge y otros basados en Chromium). Como las apps comparten dominio, con una ya instalada el navegador puede no ofrecer otra en el mismo dispositivo.

## Uso sin conexión

|                                | Sin señal                                                                                                      | Al volver la señal                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Conductor**                  | Sigue trabajando: embarca, controla el viaje y reporta incidencias.                                            | La cola se envía sola, en orden.                                   |
| **Sitio público y backoffice** | Solo consulta: las pantallas ya vistas abren con la última copia, y los botones que cambian datos se bloquean. | Se confirma la sesión y los datos en pantalla se actualizan solos. |

- Una franja avisa "Sin conexión" y, al volver, "Conexión recuperada". También cuando hay red pero no internet: en ese caso la app consulta sola hasta que la API responde.
- Ninguna venta, pago ni edición queda pendiente para después: un asiento no se puede vender dos veces por una cola. Lo escrito en un formulario abierto se conserva.
- El pasajero tiene Mis compras, el detalle y sus boletos con QR con solo haber abierto la compra una vez.
- La copia queda en el dispositivo (IndexedDB) hasta 24 horas para el personal y 7 días para el pasajero, y se borra al salir de la cuenta.
- Buscar viajes, elegir asientos y pagar siempre necesitan conexión.

## App del conductor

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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/driver-install-dark.png">
  <img width="390" alt="Tarjeta para instalar la app del conductor, con los botones Instalar y Ahora no, y el botón de instalar en el cabezal" src=".github/readme/driver-install-light.png">
</picture>

- **Instalable:**
  - Instalada, se abre a pantalla completa en `/driver`.
  - La pantalla Hoy ofrece instalarla con una tarjeta (**Instalar** abre el diálogo del navegador; **Ahora no** la oculta por 7 días) y el cabezal tiene un botón para hacerlo en cualquier momento.
- **Sin señal:**
  - Un service worker guarda la app, y los datos del viaje (pasajeros, recorrido e incidencias) quedan en IndexedDB.
  - El escaneo valida el QR contra la lista guardada y avisa "Verificado sin conexión".
  - Embarques, "Llegué a", "Salir de", inicio, fin e incidencias con fotos se aplican al instante y van a una cola. Una franja avisa "Sin conexión. N acciones en cola".
- **Al volver la señal:**
  - La cola se envía en orden y cada acción conserva la hora en que ocurrió.
  - Los errores de red se reintentan con espera creciente. Si la API rechaza una acción (por ejemplo, porque otro dispositivo ya cambió el viaje), queda a la vista como conflicto.
- **El pasajero también:** el boleto con QR se guarda en el teléfono cada vez que se abre y se puede mostrar sin conexión.

Para probarla con el seed: `conductor@demo.com` hace la línea L5 (Buenos Aires a La Plata) ida y vuelta las 24 horas, así que siempre tiene un viaje en curso o por salir, con pasajeros vendidos. El embarque abre 2 horas antes de la salida y cierra 2 horas después de la llegada. Sin cámara, en **Escanear → Ingresar el código a mano** se escribe el código del boleto (por ejemplo `TK-4Q8Z2M`) o se pega el enlace de verificación del QR (`/verificar/…`). Para ver la cola, cortá la red desde las DevTools (Network → Offline).

## Stack

| Capa      | Tecnología                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------- |
| Web       | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, TanStack Query, Leaflet, Recharts |
| API       | NestJS 11, Prisma 7 (PostgreSQL 17), Redis 7 (ioredis), nestjs-zod, Socket.IO, pino, Swagger    |
| Offline   | Service worker propio, IndexedDB (`idb-keyval`), persistencia de TanStack Query                 |
| Servicios | Mercado Pago, Resend, Cloudflare R2 (API compatible con S3, URLs prefirmadas), OSRM             |
| Tests     | Vitest, Supertest, Testing Library, Playwright, axe-core                                        |
| Infra     | Docker, Caddy, GitHub Actions, VPS compartida                                                   |

## Estructura

```
apps/
  api/        NestJS: auth, red, flota, horarios y viajes, venta y pagos, embarque, control
              del viaje, reportes, auditoría, archivos (R2) y tiempo real
    scripts/  explain.ts: EXPLAIN ANALYZE de las consultas calientes; trace-demo-routes.ts:
              calcula los trazados del seed
    assets/   trazados y fotos de la demo
  web/        Next.js: sitio público, backoffice /admin y app del conductor /driver
    public/   service worker, manifiestos e íconos de las apps instalables
    e2e/      Playwright: compra, backoffice, conductor, offline, instalación, mapas, temas y accesibilidad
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
pnpm db:up          # PostgreSQL en 127.0.0.1:5433 (boleteria_dev y boleteria_test) y Redis en 127.0.0.1:6381
pnpm db:migrate
pnpm db:seed        # red nacional, flota, 30 días de viajes, 7 días de historia y usuarios demo
pnpm dev            # web en http://localhost:3001, API en http://localhost:4001
```

- Swagger: http://localhost:4001/api/docs
- Healthcheck: http://localhost:4001/api/v1/health

Sin credenciales externas todo funciona en local:

- Sin `MP_ACCESS_TOKEN`, el pago pasa por un simulador de Mercado Pago.
- Sin `RESEND_API_KEY`, los emails se escriben en el log de la API con su enlace.
- Sin R2, las subidas de archivos responden 503, pero el resto funciona.
- Sin `REDIS_URL`, la API lee siempre de PostgreSQL. `GET /health` dice en `cache` si está `ok`, `down` u `off`. Si corrés el seed con la API andando, lo público puede tardar hasta 5 minutos en verse.
- `OSRM_URL` vacío usa el servidor público de demo de OSRM para "Trazar por rutas". Sin red, trazar avisa que no se pudo y el resto funciona; el trazado también se puede dibujar a mano.

El seed carga una empresa completa: una terminal y una sucursal por provincia, 20 líneas con sus recorridos trazados por las rutas, la flota y los conductores para cubrir todos los viajes, y una semana de ventas, embarques, demoras, incidencias y auditoría. Si la base ya tiene datos no hace nada; con `SEED_RESET=true` borra todo y lo carga de nuevo. Las fotos de los micros necesitan R2 y las carga solo el reinicio diario (sus autores están en [`CREDITS.md`](apps/api/assets/demo/vehicles/CREDITS.md)).

El service worker solo se registra en el build de producción (`pnpm build` y después `pnpm --filter @boleteria/web start`). En `pnpm dev` la cola offline funciona igual, pero las páginas no quedan guardadas.

Los puertos (5433, 6381, 3001, 4001) no chocan con los otros proyectos del portfolio, así que pueden correr a la vez.

## Demo viva

Con `DEMO_MODE=true` en la API (apagado por defecto), la demo funciona como una empresa en marcha:

- **Simulación:** cada 15 segundos, compradores, vendedores, conductores y operadores hacen lo que toca. Hay ventas online y de ventanilla, embarques, llegadas y salidas de cada parada, demoras e incidencias, distintas cada día. Pasa por los mismos servicios que un usuario real, pero no llama a Mercado Pago ni manda emails.
- **Pausa por usuario:** si alguien entra con una cuenta, la simulación deja de actuar por esa cuenta y sigue con las demás. Retoma cuando cierra la sesión o pasa 30 minutos sin usarla. Con un administrador conectado sigue todo igual.
- **Reinicio diario:** a la medianoche de Argentina se borran **todos los datos y archivos** y se cargan de nuevo. Si a esa hora la API estaba apagada, lo hace al arrancar.

> `DEMO_MODE=true` vacía la base a la que apunta la API la primera vez que arranca. No lo actives sobre datos que quieras conservar.

## Usuarios demo

El login tiene un botón "Entrar como..." por rol. También se puede ingresar a mano: todos usan la contraseña `demo1234` (los crea `pnpm db:seed`):

| Email                | Rol           | Entra a                                                       |
| -------------------- | ------------- | ------------------------------------------------------------- |
| `admin@demo.com`     | Administrador | `/admin`, todo, incluidos reportes, usuarios y auditoría      |
| `operador@demo.com`  | Operaciones   | `/admin`: red, flota, horarios, viajes, compras e incidencias |
| `vendedor@demo.com`  | Vendedor      | `/admin`: ventanilla y compras de su sucursal                 |
| `conductor@demo.com` | Conductor     | `/driver`: sus viajes, pasajeros por parada y escáner         |
| `cliente@demo.com`   | Cliente       | Mis compras                                                   |

Cada sucursal tiene además su operador y su vendedor, con la misma contraseña: por ejemplo `operador.cordoba@demo.com` y `vendedor.cordoba@demo.com`.

## Scripts

| Script                                               | Qué hace                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                                           | API y web en modo desarrollo                               |
| `pnpm build`                                         | Build de todos los paquetes                                |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Calidad                                                    |
| `pnpm test`                                          | Tests unitarios (Vitest)                                   |
| `pnpm test:e2e`                                      | e2e de la API contra `boleteria_test`                      |
| `pnpm test:e2e:web`                                  | e2e del navegador (Playwright, usa el Chrome instalado)    |
| `pnpm db:up` / `pnpm db:migrate` / `pnpm db:seed`    | Base de datos y Redis locales                              |
| `pnpm --filter @boleteria/api explain`               | `EXPLAIN ANALYZE` de las consultas calientes sobre el seed |

## Calidad

- **Tests:**
  - Unitarios de las reglas de negocio (tramos, precios, veredictos de embarque, cola offline, catálogo de auditoría).
  - e2e de la API contra una base de test real, incluidas 20 reservas simultáneas del mismo asiento (se vende una sola).
  - e2e del caché contra un Redis real: aciertos, invalidación por grupo, datos frescos y corte de la conexión (se saltean sin `REDIS_URL_TEST`).
  - Playwright de los flujos completos: compra con pago, ventanilla, conductor con y sin señal e instalación de la app, backoffice, mapas y el editor del trazado.
  - Los tests nunca llaman al OSRM público: la API y Playwright usan un OSRM falso local.
- **Accesibilidad:** `e2e/a11y.spec.ts` recorre con axe las pantallas clave de cada superficie, en claro y oscuro, sin violaciones serias de WCAG 2.1 AA. También exige el salto al contenido, el foco en `main` y un `h1` por pantalla.
- **Performance:** los índices salen de `EXPLAIN ANALYZE` de las consultas reales. Hay índices parciales para los boletos activos y las reservas, trigramas para buscar paradas y GiST para las reglas de no superposición.
- **CI:** GitHub Actions corre lint, typecheck, tests, e2e de la API y Playwright en cada PR.

## Despliegue

Docker en una VPS compartida con los otros proyectos, detrás de Caddy, en `rutanacional.alexis-cruz.website`. Cada push a `main` con CI en verde se despliega por SSH: migraciones, imágenes nuevas y backups diarios de la base a R2. Detalle en [deploy/README.md](deploy/README.md).
