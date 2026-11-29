"""SIGEC API - punto de entrada de la aplicación FastAPI.

Documentación interactiva (Swagger): http://localhost:8000/docs
"""
import base64
import logging
import os
import re
import secrets
from urllib.parse import unquote
from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from .db import consultar_uno, inicializar_esquema, pool, usuario_ctx
from .routers import todos


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open(wait=True, timeout=60)  # espera a que la BD acepte conexiones
    logging.getLogger("uvicorn").info("SIGEC BD: %s", inicializar_esquema())
    yield
    pool.close()


app = FastAPI(
    title="SIGEC API",
    description=(
        "**Sistema Integral de Gestión de Citas** para una clínica.\n\n"
        "La API expone CRUD de catálogos y consume la lógica programada en PostgreSQL: "
        "funciones `fn_*`, procedimientos `sp_*`, vistas `vw_*` y triggers de auditoría, "
        "validación y control de inventario."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

for router in todos:
    app.include_router(router)

# Protección opcional (recomendada al publicar en Internet, p. ej. Railway):
# si APP_PASSWORD está definida, toda la app pide usuario y contraseña (HTTP Basic).
APP_USER = os.getenv("APP_USER", "sigec")
APP_PASSWORD = os.getenv("APP_PASSWORD")


def _operador(request: Request, usuario_basic: str | None) -> str | None:
    """Nombre del operador: cabecera X-Usuario (la envía la interfaz) o el usuario HTTP Basic."""
    crudo = unquote(request.headers.get("x-usuario", "")).strip()
    limpio = re.sub(r"[^\w .@-]", "", crudo, flags=re.UNICODE)[:60].strip()
    return limpio or usuario_basic


@app.middleware("http")
async def proteger(request: Request, call_next):
    usuario_basic = None
    if APP_PASSWORD and request.url.path != "/health":
        ok = False
        cab = request.headers.get("authorization", "")
        if cab.lower().startswith("basic "):
            try:
                usuario, _, clave = base64.b64decode(cab[6:]).decode().partition(":")
                ok = secrets.compare_digest(usuario, APP_USER) and secrets.compare_digest(clave, APP_PASSWORD)
                usuario_basic = usuario if ok else None
            except Exception:
                ok = False
        if not ok:
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="SIGEC"'})
    usuario_ctx.set(_operador(request, usuario_basic))
    return await call_next(request)


# Traduce los errores de PostgreSQL a respuestas HTTP claras.
# Los mensajes de RAISE EXCEPTION de los procedimientos y triggers llegan al cliente.
ERRORES_SQL = {
    "P0001": (400, "regla_de_negocio"),       # RAISE EXCEPTION en procedimientos/triggers
    "P0002": (404, "no_encontrado"),
    "23505": (409, "registro_duplicado"),     # unique_violation
    "23503": (409, "violacion_llave_foranea"),
    "23514": (400, "restriccion_check"),
    "23502": (400, "campo_obligatorio"),
    "22P02": (400, "dato_invalido"),
    "22007": (400, "fecha_invalida"),
    "22008": (400, "fecha_fuera_de_rango"),
}


@app.exception_handler(psycopg.Error)
async def manejar_error_bd(request: Request, exc: psycopg.Error):
    codigo = exc.sqlstate or ""
    status, tipo = ERRORES_SQL.get(codigo, (500, "error_base_de_datos"))
    detalle = exc.diag.message_primary or str(exc)
    if exc.diag.message_detail:
        detalle += f" ({exc.diag.message_detail})"
    return JSONResponse(status_code=status, content={"error": tipo, "detalle": detalle, "sqlstate": codigo})


STATIC = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/", include_in_schema=False)
def interfaz():
    """Interfaz web de SIGEC (HTML + JS que consume esta misma API)."""
    return FileResponse(STATIC / "index.html")


@app.get("/api", tags=["Sistema"], summary="Información de la API")
def info_api():
    return {"sistema": "SIGEC", "version": app.version, "documentacion": "/docs", "interfaz": "/"}


@app.get("/health", tags=["Sistema"], summary="Estado de la API y de la base de datos")
def health():
    fila = consultar_uno("SELECT version() AS postgres, now() AS hora_servidor")
    return {"api": "ok", "base_de_datos": "ok", **fila}
