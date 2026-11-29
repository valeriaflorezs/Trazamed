# Despliegue en Railway (API + PostgreSQL)

Arquitectura en la nube: **servicio `sigec-api`** (Dockerfile de la raíz) + **servicio `Postgres`** (plugin de Railway).
El navegador solo habla con la API; la API habla con Postgres por la red privada (`postgres.railway.internal`).

## Pasos (panel web, ~10 min)
1. Subir el repo a GitHub (el `Dockerfile` y `railway.json` están en la raíz).
2. railway.com → **New Project → Deploy from GitHub repo** → elegir el repo. Railway detecta `Dockerfile` y `railway.json`.
3. En el mismo proyecto: **+ New → Database → Add PostgreSQL**.
4. En el servicio de la API → **Variables**:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`  (referencia al plugin; usa la red privada)
   - `APP_PASSWORD` = una clave (activa usuario/contraseña HTTP Basic; usuario por defecto `sigec`)
   - opcional `APP_USER`
5. **Settings → Networking → Generate Domain** → abrir la URL pública.
6. En el primer arranque la API detecta que la BD está vacía y ejecuta `sql/01..06` sola (`inicializar_esquema`).

## Por qué hay cambios respecto a docker-compose
| Local (compose) | Railway |
|---|---|
| Postgres monta `./sql` en `docker-entrypoint-initdb.d` | No existe esa carpeta → la API aplica los scripts al arrancar si falta el esquema |
| `DB_HOST=db` | `DATABASE_URL` inyectada por el plugin |
| Puerto fijo 8000 | Railway define `PORT` (el Dockerfile lo respeta) |
| BD en `America/Bogota` por comando | Cada conexión fija `timezone=America/Bogota` |
| Sin autenticación | `APP_PASSWORD` protege toda la app (la API tiene DELETE abierto) |

## Con CLI
```
railway login
railway init
railway add --database postgres
railway up
railway variables --set "APP_PASSWORD=..."
railway domain
```

## Reiniciar datos de prueba
Plugin Postgres → **Data** (o `railway connect postgres`) → `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` y reiniciar la API.
