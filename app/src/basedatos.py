"""Exploración de la base de datos desde la app: esquema (tablas, llaves, índices,
vistas, rutinas, triggers) y consola SQL de SOLO LECTURA.

Seguridad de la consola (defensa en capas):
  1. Una sola sentencia que empiece por SELECT / WITH / EXPLAIN / SHOW / VALUES / TABLE.
  2. Se ejecuta dentro de una transacción READ ONLY (PostgreSQL rechaza cualquier
     escritura, aunque venga dentro de un CTE o de una función) y siempre termina en ROLLBACK.
  3. Tope de tiempo (statement_timeout) y de filas devueltas.
  4. Rol de PostgreSQL sin privilegios (`trazamed_lectura`): solo SELECT sobre las tablas del negocio, sin acceso a
     `usuario` y sin ser superusuario. Es la barrera real; la lista de bloqueo (5) solo mejora los mensajes.
  5. Lista de bloqueo: la tabla `usuario` (hashes de contraseña), catálogos de roles,
     lectura de archivos del servidor y funciones que ejecutan SQL dinámico.
"""
import re
import time
from datetime import timedelta
from typing import Any

import logging
import psycopg
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from psycopg.rows import tuple_row
from pydantic import BaseModel, Field

from .db import consultar, pool

router = APIRouter(prefix="/bd", tags=["Base de datos"])

ROL = "trazamed_lectura"
ROL_OK = False
MAX_FILAS = 500
TIMEOUT = "8s"
PERMITIDAS = {"select", "with", "explain", "show", "values", "table"}
BLOQUEO = re.compile(
    r"\b(usuario|limite_intentos|pg_authid|pg_shadow|pg_user|pg_roles|pg_auth_members|pg_stat_activity|pg_stat_ssl|pg_hba_file_rules"
    r"|pg_read_\w*|pg_ls_\w*|pg_stat_file|pg_file_\w*|pg_logdir_ls|lo_\w+|dblink\w*|copy|set_config|pg_sleep_for"
    r"|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_switch_wal|pg_promote"
    r"|\w*_to_xml\w*|xpath\w*|current_setting)\b",
    re.I,
)


def asegurar_rol_lectura() -> None:
    """Crea (o actualiza) el rol de solo lectura con el que corre la consola SQL. Se ejecuta en cada arranque."""
    global ROL_OK
    log = logging.getLogger("uvicorn")
    try:
        with pool.connection() as conn:
            conn.execute(
                f"""DO $$ BEGIN
                      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{ROL}') THEN
                        CREATE ROLE {ROL} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
                      END IF;
                    END $$"""
            )
            conn.execute(f"GRANT {ROL} TO CURRENT_USER")
            conn.execute(f"GRANT USAGE ON SCHEMA public TO {ROL}")
            conn.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {ROL}")
            conn.execute(f"GRANT SELECT ON ALL TABLES IN SCHEMA public TO {ROL}")
            for privada in ("usuario", "limite_intentos"):
                conn.execute(f"REVOKE ALL ON TABLE {privada} FROM {ROL}")
            conn.execute(f"SET LOCAL ROLE {ROL}")  # comprobación: la sesión puede asumir el rol
            if conn.execute("SELECT has_table_privilege(current_user, 'usuario', 'SELECT') AS p").fetchone()["p"]:
                raise RuntimeError("el rol de lectura todavía puede leer la tabla usuario")
        ROL_OK = True
        log.info("Trazamed BD: consola SQL con el rol sin privilegios «%s»", ROL)
    except Exception as e:  # sin el rol, la consola sigue protegida por READ ONLY y la lista de bloqueo
        ROL_OK = False
        log.warning("Trazamed BD: no se pudo preparar el rol de lectura (%s). La consola usa solo READ ONLY + lista de bloqueo.", e)


def _sin_ruido(sql: str) -> str:
    """SQL sin comentarios ni literales entre comillas (para validarlo sin falsos positivos)."""
    s = re.sub(r"/\*.*?\*/", " ", sql, flags=re.S)
    s = re.sub(r"--[^\n]*", " ", s)
    s = re.sub(r"\$(\w*)\$.*?\$\1\$", "''", s, flags=re.S)
    s = re.sub(r"'(?:[^']|'')*'", "''", s)
    return s


def validar(sql: str) -> str:
    sql = (sql or "").strip()
    if not sql:
        raise HTTPException(400, "Escriba una consulta")
    limpio = _sin_ruido(sql).strip().rstrip(";").strip()
    if ";" in limpio:
        raise HTTPException(400, "Solo se permite una sentencia por ejecución")
    primera = (re.match(r"\(*\s*([a-zA-Z]+)", limpio) or [None, ""])[1].lower()
    if primera not in PERMITIDAS:
        raise HTTPException(400, "La consola es de solo lectura: use SELECT, WITH, EXPLAIN o SHOW")
    m = BLOQUEO.search(limpio)
    if m:
        raise HTTPException(403, f"Consulta no permitida: «{m.group(0)}» está restringido en la consola")
    return sql.rstrip().rstrip(";")


def _json(v: Any) -> Any:
    if isinstance(v, (bytes, bytearray, memoryview)):
        return "\\x" + bytes(v).hex()
    if isinstance(v, timedelta):
        return str(v)
    if isinstance(v, (list, tuple)):
        return [_json(x) for x in v]
    return v


class Consulta(BaseModel):
    sql: str = Field(..., max_length=5000)


@router.post("/consulta", summary="Consulta abierta de solo lectura")
def consulta(datos: Consulta):
    sql = validar(datos.sql)
    t0 = time.perf_counter()
    try:
        with pool.connection() as conn:
            conn.execute("SET TRANSACTION READ ONLY")
            if ROL_OK:
                conn.execute(f"SET LOCAL ROLE {ROL}")
            conn.execute(f"SET LOCAL statement_timeout = '{TIMEOUT}'")
            cur = conn.cursor(row_factory=tuple_row)
            try:
                cur.execute(sql)
                columnas = [d.name for d in cur.description] if cur.description else []
                filas = cur.fetchmany(MAX_FILAS + 1) if columnas else []
            finally:
                conn.rollback()
    except psycopg.Error as e:
        msg = e.diag.message_primary or str(e)
        if e.diag.message_hint:
            msg += f" — {e.diag.message_hint}"
        pos = int(e.diag.statement_position) if (e.diag.statement_position or "").isdigit() else None
        return JSONResponse(status_code=400, content={"error": "sql", "detalle": msg, "sqlstate": e.sqlstate, "posicion": pos})
    cortado = len(filas) > MAX_FILAS
    return {
        "columnas": columnas,
        "filas": [[_json(v) for v in f] for f in filas[:MAX_FILAS]],
        "total": min(len(filas), MAX_FILAS),
        "cortado": cortado,
        "ms": round((time.perf_counter() - t0) * 1000, 1),
    }


def _q(nombre: str) -> str:
    return '"' + nombre.replace('"', '""') + '"'


@router.get("/esquema", summary="Esquema completo: tablas, llaves, índices, vistas, rutinas y triggers")
def esquema():
    cols = consultar(
        """SELECT c.relname AS tabla, a.attnum, a.attname AS columna, format_type(a.atttypid, a.atttypmod) AS tipo,
                  a.attnotnull AS obligatorio, pg_get_expr(d.adbin, d.adrelid) AS defecto,
                  pg_total_relation_size(c.oid) AS bytes
           FROM pg_class c
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
           LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
           WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname <> 'limite_intentos'
           ORDER BY c.relname, a.attnum"""
    )
    cons = consultar(
        """SELECT cl.relname AS tabla, co.conname AS nombre, co.contype AS tipo, pg_get_constraintdef(co.oid) AS def,
                  ARRAY(SELECT a.attname FROM unnest(co.conkey) k JOIN pg_attribute a ON a.attrelid = co.conrelid AND a.attnum = k) AS columnas,
                  fc.relname AS ref_tabla,
                  ARRAY(SELECT a.attname FROM unnest(co.confkey) k JOIN pg_attribute a ON a.attrelid = co.confrelid AND a.attnum = k) AS ref_columnas,
                  co.confdeltype AS al_borrar
           FROM pg_constraint co
           JOIN pg_class cl ON cl.oid = co.conrelid
           LEFT JOIN pg_class fc ON fc.oid = co.confrelid
           WHERE co.connamespace = 'public'::regnamespace
           ORDER BY cl.relname, co.contype, co.conname"""
    )
    idx = consultar(
        "SELECT tablename AS tabla, indexname AS nombre, indexdef AS def FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname"
    )
    nombres = sorted({c["tabla"] for c in cols})
    conteos = {}
    if nombres:
        union = " UNION ALL ".join(f"SELECT '{n}' AS t, count(*) AS n FROM {_q(n)}" for n in nombres)
        conteos = {r["t"]: r["n"] for r in consultar(union)}

    ACCION = {"a": "NO ACTION", "r": "RESTRICT", "c": "CASCADE", "n": "SET NULL", "d": "SET DEFAULT"}
    tablas = {}
    for c in cols:
        t = tablas.setdefault(c["tabla"], {"nombre": c["tabla"], "filas": conteos.get(c["tabla"], 0), "bytes": c["bytes"], "columnas": [], "restricciones": [], "indices": []})
        t["columnas"].append({"nombre": c["columna"], "tipo": c["tipo"], "obligatorio": c["obligatorio"], "defecto": c["defecto"], "pk": False, "uk": False, "fk": None})
    for k in cons:
        t = tablas.get(k["tabla"])
        if not t:
            continue
        t["restricciones"].append({"nombre": k["nombre"], "tipo": {"p": "PRIMARY KEY", "f": "FOREIGN KEY", "u": "UNIQUE", "c": "CHECK"}.get(k["tipo"], k["tipo"]), "def": k["def"]})
        for col in t["columnas"]:
            if col["nombre"] in k["columnas"]:
                if k["tipo"] == "p":
                    col["pk"] = True
                elif k["tipo"] == "u" and len(k["columnas"]) == 1:
                    col["uk"] = True
                elif k["tipo"] == "f" and len(k["columnas"]) == 1:
                    col["fk"] = {"tabla": k["ref_tabla"], "columna": k["ref_columnas"][0], "al_borrar": ACCION.get(k["al_borrar"], "")}
    for i in idx:
        if i["tabla"] in tablas:
            tablas[i["tabla"]]["indices"].append({"nombre": i["nombre"], "def": i["def"]})

    vistas = consultar(
        """SELECT viewname AS nombre, definition AS def FROM pg_views WHERE schemaname = 'public' ORDER BY viewname"""
    )
    rutinas = consultar(
        """SELECT p.proname AS nombre, CASE p.prokind WHEN 'p' THEN 'procedimiento' ELSE 'funcion' END AS tipo,
                  pg_get_function_arguments(p.oid) AS argumentos, pg_get_function_result(p.oid) AS retorna,
                  l.lanname AS lenguaje, pg_get_functiondef(p.oid) AS def
           FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
           WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f', 'p')
             AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
           ORDER BY p.prokind DESC, p.proname"""
    )
    triggers = consultar(
        """SELECT t.tgname AS nombre, c.relname AS tabla, pg_get_triggerdef(t.oid) AS def, p.proname AS rutina
           FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
           WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace
           ORDER BY c.relname, t.tgname"""
    )
    info = consultar("SELECT version() AS version, current_database() AS base, pg_size_pretty(pg_database_size(current_database())) AS tamano")[0]
    return {
        "base": info["base"], "version": info["version"].split(",")[0], "tamano": info["tamano"],
        "tablas": list(tablas.values()), "vistas": vistas, "rutinas": rutinas, "triggers": triggers,
    }
