# Seguridad de Trazamed

## Base de datos
- Todas las consultas de la API son parametrizadas; los nombres de tabla/columna del CRUD usan `psycopg.sql.Identifier` (sin inyección SQL).
- Integridad en la propia BD: PK/FK, `CHECK`, `UNIQUE`, índice único parcial contra doble reserva, triggers de validación y auditoría.
- **Consola SQL** (`POST /bd/consulta`), defensa en capas:
  1. rol de PostgreSQL `trazamed_lectura` (sin superusuario, solo `SELECT`, sin acceso a `usuario`) — la barrera real;
  2. transacción `READ ONLY` con rollback siempre, `statement_timeout` de 8 s y tope de 500 filas;
  3. una sola sentencia que empiece por SELECT/WITH/EXPLAIN/SHOW;
  4. lista de bloqueo (mejora los mensajes de error).
- Por hacer / recomendado: que la API se conecte con un rol propio sin `SUPERUSER` (hoy usa el usuario de Railway) y, a futuro, `GRANT` por tabla según rol.

## Aplicación
- Contraseñas: PBKDF2-HMAC-SHA256, 600 000 iteraciones, sal aleatoria; los hashes antiguos se actualizan al iniciar sesión.
- Sesión: cookie `HttpOnly; Secure; SameSite=Lax` firmada con HMAC (`SECRET_KEY`).
- Límite de intentos por IP+usuario y global por cuenta; la IP se toma del **final** de `X-Forwarded-For` (lo añade el proxy; el resto lo escribe el cliente).
- Cabeceras: CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` en la API.
- CSRF: `SameSite` + comprobación de `Origin` en POST/PUT/PATCH/DELETE.
- Errores inesperados de PostgreSQL no revelan el esquema al cliente (se registran en el servidor).
- Solo el rol `ADMIN` puede eliminar registros. `REGISTRO_ABIERTO=false` cierra el alta de cuentas.
- Contenedor sin privilegios (usuario no root).

## Sesión, bloqueo y contraseñas

- **Inactividad:** la cookie lleva la última actividad y el servidor la rechaza pasados 15 min (+30 s de margen). Las peticiones automáticas (`/health`) no la renuevan. El navegador avisa a 1 min y cierra la sesión.
- **Bloqueo:** 5 fallos seguidos bloquean la cuenta 15 min (HTTP 423); el administrador puede desbloquear. Las cuentas demo están exentas.
- **Contraseñas:** mínimo 10 caracteres, mayúscula, minúscula y número; no puede contener el usuario ni ser una clave común.
- **Trazabilidad:** inicios, fallos, bloqueos, desbloqueos y cierres por inactividad se registran en `auditoria_acceso`.
