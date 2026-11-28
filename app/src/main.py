"""SIGEC API - punto de entrada de la aplicación FastAPI.

Documentación interactiva (Swagger): http://localhost:8000/docs
"""
from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from .db import consultar_uno, pool
from .routers import todos


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open(wait=True, timeout=60)  # espera a que la BD acepte conexiones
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
