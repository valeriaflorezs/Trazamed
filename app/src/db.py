"""Conexión a PostgreSQL mediante un pool de conexiones.

Dos modos de configuración:
  * docker-compose local: DB_HOST=db, DB_USER, DB_PASSWORD... (host = nombre del servicio)
  * Railway / nube: una sola variable DATABASE_URL (la inyecta el plugin de Postgres).

Cada `with pool.connection()` es una transacción: si el bloque termina bien se
hace COMMIT, y si se lanza una excepción se hace ROLLBACK automáticamente.
La zona horaria de la sesión se fija en America/Bogota para que now(),
CURRENT_DATE y las validaciones de "cita en el pasado" no dependan del servidor.
"""
import os
from contextvars import ContextVar
from pathlib import Path
from typing import Any, Optional

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

TZ = os.getenv("APP_TZ", "America/Bogota")

if os.getenv("DATABASE_URL"):
    CONNINFO = os.environ["DATABASE_URL"]
else:
    CONNINFO = (
        f"host={os.getenv('DB_HOST', 'db')} "
        f"port={os.getenv('DB_PORT', '5432')} "
        f"dbname={os.getenv('DB_NAME', 'sigec')} "
        f"user={os.getenv('DB_USER', 'sigec')} "
        f"password={os.getenv('DB_PASSWORD', 'sigec_pass')} "
        f"application_name=sigec_api"
    )

pool = ConnectionPool(
    CONNINFO,
    min_size=1,
    max_size=int(os.getenv("DB_POOL_MAX", "10")),
    kwargs={"row_factory": dict_row, "options": f"-c timezone={TZ}"},
    open=False,
)


def inicializar_esquema() -> str:
    """Crea el modelo y carga los datos si la BD está vacía.

    En docker-compose esto no hace nada (Postgres ya ejecutó ./sql con
    docker-entrypoint-initdb.d). En Railway, que no monta esa carpeta, aplica
    los 6 scripts en orden la primera vez. Es idempotente: si la tabla
    `especialidad` existe, no toca nada.
    """
    carpeta = Path(os.getenv("SQL_DIR", Path(__file__).resolve().parents[2] / "sql"))
    with pool.connection() as conn:
        if conn.execute("SELECT to_regclass('public.especialidad') AS t").fetchone()["t"]:
            return "esquema existente"
        scripts = sorted(carpeta.glob("*.sql"))
        if not scripts:
            return f"sin scripts en {carpeta}"
        for s in scripts:
            conn.execute(s.read_text(encoding="utf-8"))
        return f"esquema creado con {len(scripts)} scripts"


# Operador que hace la petición (lo fija el middleware de main.py). Se envía a la BD
# con set_config('sigec.usuario', ..., true) dentro de la misma transacción, y el
# trigger de auditoría lo guarda en auditoria_cita.usuario_app.
usuario_ctx: ContextVar[Optional[str]] = ContextVar("usuario_sigec", default=None)


def _ejecutar(conn, sql: Any, params: Optional[Any]):
    usuario = usuario_ctx.get()
    if usuario:
        conn.execute("SELECT set_config('sigec.usuario', %s, true)", (usuario,))
    return conn.execute(sql, params)


def consultar(sql: Any, params: Optional[Any] = None) -> list[dict]:
    """Ejecuta un SELECT y devuelve todas las filas como diccionarios."""
    with pool.connection() as conn:
        return _ejecutar(conn, sql, params).fetchall()


def consultar_uno(sql: Any, params: Optional[Any] = None) -> Optional[dict]:
    """Ejecuta una sentencia y devuelve la primera fila (o None)."""
    with pool.connection() as conn:
        return _ejecutar(conn, sql, params).fetchone()


def ejecutar(sql: Any, params: Optional[Any] = None) -> int:
    """Ejecuta INSERT/UPDATE/DELETE/CALL y devuelve las filas afectadas."""
    with pool.connection() as conn:
        return _ejecutar(conn, sql, params).rowcount
