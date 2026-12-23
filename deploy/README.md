# Despliegue en la VPS

Ruta Nacional corre en Docker en la VPS compartida del portfolio (Ubuntu 24.04, usuario `deploy` en el grupo `docker`, sin `sudo`). Sigue el mismo flujo que gastronómico.

```
                    ┌──────────── red Docker "portfolio" ─────────────┐
internet ─ 80/443 ─ │ portfolio-caddy ─┬─ boleteria-web:3000           │
                    │                  └─ boleteria-api:4000 ─┐        │
                    │ portfolio-postgres:5432 ◄──────────────┤        │
                    └────────────────────────────────────────┼────────┘
                    ┌── red interna "boleteria_cache" ───────┼────────┐
                    │ boleteria-redis:6379 ◄─────────────────┘        │
                    └─────────────────────────────────────────────────┘
```

**Infraestructura compartida.** Caddy y PostgreSQL (`portfolio-caddy`, `portfolio-postgres`, red `portfolio`) son del repo de gastronómico (`deploy/infra/`). Este repo no los levanta ni los redefine: `deploy.sh` solo verifica que estén corriendo.

**Redis.** Es propio de este proyecto: lo levanta el mismo `docker-compose.yml`, en una red interna que solo comparte con la API, sin puertos publicados ni persistencia (64 MB, descarta lo menos usado). No necesita configuración ni backups: si se reinicia arranca vacío, y si se cae la API sigue leyendo de PostgreSQL.

| Pieza    | Archivo                                    | Qué es                                                               |
| -------- | ------------------------------------------ | -------------------------------------------------------------------- |
| Proyecto | `deploy/docker-compose.yml` + `Dockerfile` | Imágenes `api`, `web` y `migrate`, y el Redis del caché              |
| Sitio    | `deploy/caddy/boleteria.caddy`             | Bloque de Caddy; el deploy lo copia a `~/portfolio/infra/sites/`     |
| Base     | `deploy/bootstrap-project-db.sh`           | Crea `boleteria_db` y `boleteria_app` la primera vez y guarda la URL |
| Backups  | `deploy/backup.sh`                         | `pg_dump` diario a R2                                                |

## Archivos en la VPS (fuera de git, `chmod 600`)

| Archivo                         | Contenido                                                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/portfolio/secrets.env`       | Compartido: `ACME_EMAIL` y credenciales de R2 para backups (`BACKUP_BUCKET`, `AWS_*`)                                                                                                                                  |
| `~/portfolio/infra/.env`        | Compartido: `PORTFOLIO_DIR`, `POSTGRES_PASSWORD`                                                                                                                                                                       |
| `~/portfolio/boleteria/api.env` | Entorno de la API: `DATABASE_URL` y `JWT_ACCESS_SECRET` (generadas por `deploy.sh`), `CORS_ORIGIN`, `PUBLIC_WEB_URL`, `R2_*`, `RESEND_API_KEY`, `MAIL_FROM`, `MP_*`, `SIGNING_SECRET` (generada por `deploy.sh`), etc. |

## Primer despliegue

Requisitos: la infraestructura compartida ya está corriendo y el registro DNS A de `rutanacional.alexis-cruz.website` apunta a la VPS (sin proxy de Cloudflare, así Caddy saca el certificado por HTTP-01).

```bash
git clone https://github.com/alexiscruz1403/sistema-boleteria.git ~/apps/boleteria
cd ~/apps/boleteria
bash deploy/setup-vps.sh        # crea ~/portfolio/boleteria/api.env
bash deploy/deploy.sh           # base del proyecto + build + migraciones + arranque + Caddy
bash deploy/app.sh run --rm migrate pnpm exec prisma db seed   # datos de demo, solo si no se usa DEMO_MODE
```

Comprobar: `curl https://rutanacional.alexis-cruz.website/api/v1/health`. Tiene que decir `"cache":"ok"`.

Los usuarios demo entran con un clic desde el login, también el administrador: cualquiera puede cambiar los datos publicados. El seed no pasa por la API, así que lo público puede tardar hasta 5 minutos en reflejarlo; `bash deploy/app.sh restart api` lo renueva al instante.

## Demo viva

`DEMO_MODE=true` en `~/portfolio/boleteria/api.env` enciende la simulación de usuarios y el reinicio diario (ver "Demo viva" en el README principal). Activarlo **borra todos los datos y archivos del proyecto** en el primer arranque, y después cada medianoche de Argentina:

```bash
bash deploy/backup.sh           # respalda la base; los archivos de R2 no se respaldan
echo "DEMO_MODE=true" >> ~/portfolio/boleteria/api.env
bash deploy/app.sh up -d api    # recrea el contenedor con la variable nueva
bash deploy/app.sh logs -f api  # "Demo reset in N s"
```

- El reinicio tarda unos segundos; mientras tanto la API responde 503, salvo `/health`.
- La base se reemplaza en una sola transacción: si falla, quedan los datos anteriores y vuelve a probar en la hora siguiente.
- En R2 solo borra lo que está bajo `R2_PREFIX`. Los backups (`backups/`) y los otros proyectos quedan afuera.
- La fecha del último reinicio está en la tabla `demo_state`. Para forzar uno: `DELETE FROM demo_state` y reiniciar la API.
- Para apagarlo, `DEMO_MODE=false` y recrear el contenedor: los datos quedan como están.

## Archivos (R2)

Para habilitar el almacenamiento, completar en `~/portfolio/boleteria/api.env`:

```bash
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...        # token propio del proyecto, con escritura solo sobre el bucket
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...
R2_PUBLIC_URL=https://files.ejemplo.com   # dominio público del bucket
R2_PREFIX=boleteria/
```

`deploy/app.sh` toma `R2_PUBLIC_URL` como `NEXT_PUBLIC_ASSETS_URL` al construir la web. El bucket necesita una regla de CORS que permita `PUT` y `GET` desde `PUBLIC_WEB_URL`. Sin estas variables la API arranca igual y el almacenamiento responde 503.

## Pagos (Mercado Pago)

Para cobrar online, completar en `~/portfolio/boleteria/api.env` las credenciales de la aplicación de Mercado Pago (las de prueba para el sandbox, las productivas para cobrar de verdad):

```bash
MP_ACCESS_TOKEN=...      # Access Token de la aplicación
MP_WEBHOOK_SECRET=...    # clave secreta de las notificaciones (Webhooks)
```

En el panel de Mercado Pago, configurar las notificaciones Webhooks del evento Order hacia `https://rutanacional.alexis-cruz.website/api/v1/payments/webhooks/mercadopago`. La API rechaza con 401 las notificaciones sin una firma válida, y cada 2 minutos concilia las compras pendientes por si se pierde alguna.

Sin `MP_ACCESS_TOKEN` en producción la API arranca igual, pero "Pagar con Mercado Pago" responde 503; la venta en ventanilla sigue funcionando. Fuera de producción, sin token se usa el simulador local (`/pago-de-prueba/:orderId`).

`SIGNING_SECRET` firma los QR de los boletos y los enlaces del email. `deploy.sh` la genera en el primer deploy; cambiarla invalida los QR y los enlaces ya enviados.

## Deploys siguientes (GitHub Actions)

El job `deploy` de `.github/workflows/ci.yml` corre en cada push a `main` con CI en verde: actualiza el checkout y ejecuta `deploy/deploy.sh`. En el repo de GitHub, environment `production`:

- **Secret** `VPS_SSH_KEY`: clave privada dedicada a Actions (su pública en `~/.ssh/authorized_keys` de `deploy`).
- **Variables**: `VPS_HOST`, `VPS_USER=deploy`, `VPS_SSH_FINGERPRINT`, `PUBLIC_URL=https://rutanacional.alexis-cruz.website` y `DEPLOY_ENABLED=true` (recién después del primer deploy manual).

Las imágenes se construyen en la VPS: evitá pushear a `main` de dos proyectos a la vez.

## Backups

`deploy/backup.sh`: `pg_dump` diario de `boleteria_db` a R2 en `backups/boleteria/`, con retención de 7 días. Cron del usuario `deploy` (`crontab -e`):

```
30 4 * * * bash $HOME/apps/boleteria/deploy/backup.sh >> $HOME/logs/backup-boleteria.log 2>&1
```

Restaurar: descargar el `.dump` y `docker exec -i portfolio-postgres pg_restore -U postgres -d boleteria_db --clean < archivo.dump`.

## Operación

```bash
bash deploy/app.sh logs -f api      # logs
bash deploy/app.sh ps               # estado
bash deploy/app.sh exec redis redis-cli info stats   # aciertos del caché (keyspace_hits)
docker exec portfolio-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```
