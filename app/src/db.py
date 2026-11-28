"""Conexión a PostgreSQL mediante un pool de conexiones.

El host es el nombre del servicio de docker-compose ("db"): gracias a la red
interna de Docker, el contenedor de la API resuelve ese nombre a la IP de la BD.

Cada `with pool.connection()` es una transacción: si el bloque termina bien se
hace COMMIT, y si se lanza una excepción se hace ROLLBACK automáticamente.
"""
import os
from typing import Any, Optional

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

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
    max_size=10,
    kwargs={"row_factory": dict_row},
    open=False,
)


def consultar(sql: Any, params: Optional[Any] = None) -> list[dict]:
    """Ejecuta un SELECT y devuelve todas las filas como diccionarios."""
    with pool.connection() as conn:
        return conn.execute(sql, params).fetchall()


def consultar_uno(sql: Any, params: Optional[Any] = None) -> Optional[dict]:
    """Ejecuta una sentencia y devuelve la primera fila (o None)."""
    with pool.connection() as conn:
        return conn.execute(sql, params).fetchone()


def ejecutar(sql: Any, params: Optional[Any] = None) -> int:
    """Ejecuta INSERT/UPDATE/DELETE/CALL y devuelve las filas afectadas."""
    with pool.connection() as conn:
        return conn.execute(sql, params).rowcount
