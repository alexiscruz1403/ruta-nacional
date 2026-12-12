# Despliegue en la VPS

Boletería corre en Docker en la VPS compartida del portfolio (Ubuntu 24.04, usuario `deploy` en el grupo `docker`, sin `sudo`). Sigue el mismo flujo que gastronómico.

```
                    ┌──────────── red Docker "portfolio" ─────────────┐
internet ─ 80/443 ─ │ portfolio-caddy ─┬─ boleteria-web:3000           │
                    │                  └─ boleteria-api:4000 ─┐        │
                    │ portfolio-postgres:5432 ◄──────────────┘        │
                    └─────────────────────────────────────────────────┘
```

**Infraestructura compartida.** Caddy y PostgreSQL (`portfolio-caddy`, `portfolio-postgres`, red `portfolio`) son del repo de gastronómico (`deploy/infra/`). Este repo no los levanta ni los redefine: `deploy.sh` solo verifica que estén corriendo.

| Pieza    | Archivo                                    | Qué es                                                               |
| -------- | ------------------------------------------ | -------------------------------------------------------------------- |
| Proyecto | `deploy/docker-compose.yml` + `Dockerfile` | Imágenes `api`, `web` y `migrate`                                    |
| Sitio    | `deploy/caddy/boleteria.caddy`             | Bloque de Caddy; el deploy lo copia a `~/portfolio/infra/sites/`     |
| Base     | `deploy/bootstrap-project-db.sh`           | Crea `boleteria_db` y `boleteria_app` la primera vez y guarda la URL |
| Backups  | `deploy/backup.sh`                         | `pg_dump` diario a R2                                                |

## Archivos en la VPS (fuera de git, `chmod 600`)

| Archivo                         | Contenido                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/portfolio/secrets.env`       | Compartido: `ACME_EMAIL` y credenciales de R2 para backups (`BACKUP_BUCKET`, `AWS_*`)                                                                             |
| `~/portfolio/infra/.env`        | Compartido: `PORTFOLIO_DIR`, `POSTGRES_PASSWORD`                                                                                                                  |
| `~/portfolio/boleteria/api.env` | Entorno de la API: `DATABASE_URL` y `JWT_ACCESS_SECRET` (generadas por `deploy.sh`), `CORS_ORIGIN`, `PUBLIC_WEB_URL`, `R2_*`, `RESEND_API_KEY`, `MAIL_FROM`, etc. |

## Primer despliegue

Requisitos: la infraestructura compartida ya está corriendo y el registro DNS A de `boleteria.alexis-cruz.website` apunta a la VPS (sin proxy de Cloudflare, así Caddy saca el certificado por HTTP-01).

```bash
git clone https://github.com/alexiscruz1403/sistema-boleteria.git ~/apps/boleteria
cd ~/apps/boleteria
bash deploy/setup-vps.sh        # crea ~/portfolio/boleteria/api.env
bash deploy/deploy.sh           # base del proyecto + build + migraciones + arranque + Caddy
bash deploy/app.sh run --rm migrate pnpm exec prisma db seed   # datos de demo, una vez
```

Comprobar: `curl https://boleteria.alexis-cruz.website/api/v1/health`.

## Archivos (R2)

Para habilitar el almacenamiento, completar en `~/portfolio/boleteria/api.env`:

```bash
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...        # token propio de boletería, con escritura solo sobre el bucket
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...
R2_PUBLIC_URL=https://files.ejemplo.com   # dominio público del bucket
R2_PREFIX=boleteria/
```

`deploy/app.sh` toma `R2_PUBLIC_URL` como `NEXT_PUBLIC_ASSETS_URL` al construir la web. El bucket necesita una regla de CORS que permita `PUT` y `GET` desde `PUBLIC_WEB_URL`. Sin estas variables la API arranca igual y el almacenamiento responde 503.

## Deploys siguientes (GitHub Actions)

El job `deploy` de `.github/workflows/ci.yml` corre en cada push a `main` con CI en verde: actualiza el checkout y ejecuta `deploy/deploy.sh`. En el repo de GitHub, environment `production`:

- **Secret** `VPS_SSH_KEY`: clave privada dedicada a Actions (su pública en `~/.ssh/authorized_keys` de `deploy`).
- **Variables**: `VPS_HOST`, `VPS_USER=deploy`, `VPS_SSH_FINGERPRINT`, `PUBLIC_URL=https://boleteria.alexis-cruz.website` y `DEPLOY_ENABLED=true` (recién después del primer deploy manual).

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
docker exec portfolio-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```
