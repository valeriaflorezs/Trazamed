"""Trazamed API - punto de entrada de la aplicación FastAPI.

Páginas:  /  (landing pública)  ·  /login  ·  /app  (panel, requiere sesión)
API:      todas las rutas, salvo /auth y /health, requieren sesión iniciada.
Documentación interactiva (Swagger): /docs (requiere sesión)
"""
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import auth, basedatos, permisos, roles_api
from .db import consultar_uno, inicializar_esquema, pool, usuario_ctx
from .routers import todos

STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open(wait=True, timeout=60)  # espera a que la BD acepte conexiones
    log = logging.getLogger("uvicorn")
    log.info("Trazamed BD: %s", inicializar_esquema())
    auth.asegurar_usuarios()
    basedatos.asegurar_rol_lectura()
    log.info("Trazamed acceso: tabla usuario lista (usuario demo: %s)", auth.DEMO_USUARIO)
    yield
    pool.close()


app = FastAPI(
    title="Trazamed API",
    description=(
        "**Trazamed**, trazabilidad clínica integral: citas, consulta, fórmula, farmacia y pagos.\n\n"
        "La API expone CRUD de catálogos y consume la lógica programada en PostgreSQL: "
        "funciones `fn_*`, procedimientos `sp_*`, vistas `vw_*` y triggers de auditoría, "
        "validación y control de inventario."
    ),
    version="1.2.0",
    lifespan=lifespan,
)

app.include_router(auth.router)
app.include_router(basedatos.router)
for router in [*todos, roles_api.usuarios, roles_api.farmacia, roles_api.portal]:
    app.include_router(router)

# --------------------------------------------------------------- control de acceso
PUBLICAS_EXACTAS = {"/", "/login", "/health", "/favicon.ico"}
PUBLICAS_PREFIJO = ("/static/", "/auth/")


CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")
SIN_CSP = ("/docs", "/redoc", "/openapi.json")  # Swagger carga sus archivos desde un CDN
METODOS_ESCRITURA = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def cabeceras_seguridad(request: Request, call_next):
    ruta = request.url.path
    # Defensa CSRF adicional a SameSite: una petición que escribe y trae Origin debe venir de este mismo sitio.
    if request.method in METODOS_ESCRITURA:
        origen = request.headers.get("origin")
        if origen and origen.split("://", 1)[-1] != request.headers.get("host", ""):
            return JSONResponse({"detail": "Origen no permitido"}, status_code=403)
    resp = await call_next(request)
    h = resp.headers
    h["X-Content-Type-Options"] = "nosniff"
    h["X-Frame-Options"] = "DENY"
    h["Referrer-Policy"] = "strict-origin-when-cross-origin"
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
    h["Cross-Origin-Opener-Policy"] = "same-origin"
    if request.headers.get("x-forwarded-proto", request.url.scheme) == "https":
        h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if not ruta.startswith(SIN_CSP):
        h["Content-Security-Policy"] = CSP
    # Datos de pacientes: ni el navegador ni intermediarios deben guardarlos en caché.
    if not ruta.startswith("/static/") and ruta not in ("/", "/login"):
        h["Cache-Control"] = "no-store"
    return resp


@app.middleware("http")
async def control_acceso(request: Request, call_next):
    ruta = request.url.path
    sesion = auth.leer_sesion(request)
    if sesion and not ruta.startswith(("/static/", "/health", "/favicon.ico")):
        # El rol y el estado se leen de la BD en cada petición: un cambio de rol o una cuenta
        # desactivada surten efecto de inmediato, sin esperar a que caduque la cookie.
        u = auth.usuario_vigente(sesion["id"])
        sesion = {**sesion, "rol": u["rol"], "nombre": u["nombre"], "id_medico": u["id_medico"], "id_paciente": u["id_paciente"]} if u and u["activo"] else None
    request.state.sesion = sesion
    # El operador que queda en la auditoría es el de la sesión (no se puede falsificar desde el cliente).
    usuario_ctx.set(sesion["nombre"] if sesion else None)

    if ruta == "/login" and sesion:
        return RedirectResponse("/app", status_code=302)
    if ruta in PUBLICAS_EXACTAS or ruta.startswith(PUBLICAS_PREFIJO):
        return await call_next(request)

    if not sesion:
        if request.method == "GET" and "text/html" in request.headers.get("accept", ""):
            return RedirectResponse(f"/login?next={quote(ruta)}", status_code=302)
        return JSONResponse({"detail": "Debe iniciar sesión"}, status_code=401)
    rol, metodo = sesion.get("rol"), request.method
    if metodo == "DELETE" and rol != "ADMIN":
        auth.registrar_acceso(sesion["nombre"], rol, "ACCESO_DENEGADO", f"{metodo} {ruta}", auth._ip(request))
        return JSONResponse({"detail": "Solo un administrador puede eliminar registros"}, status_code=403)
    if ruta not in ("/app",) and not permisos.permitido(rol, metodo, ruta):
        auth.registrar_acceso(sesion["nombre"], rol, "ACCESO_DENEGADO", f"{metodo} {ruta}", auth._ip(request))
        return JSONResponse({"detail": f"Su rol ({permisos.ROLES.get(rol, rol)}) no tiene permiso para esta operación"}, status_code=403)
    if metodo == "GET" and (ruta.endswith("/consulta") or ruta == "/portal/mi-historia"):
        auth.registrar_acceso(sesion["nombre"], rol, "LECTURA_HISTORIA", f"GET {ruta}", auth._ip(request))
    return await call_next(request)


@app.middleware("http")
async def renovar_sesion(request: Request, call_next):
    """Sesión deslizante: la actividad real del usuario renueva la cookie; las consultas automáticas no."""
    resp = await call_next(request)
    ruta = request.url.path
    sesion = getattr(request.state, "sesion", None)
    if sesion and not ruta.startswith(("/static/", "/health", "/auth/logout", "/favicon.ico")):
        datos = auth.leer_sesion(request)
        if datos:
            auth.renovar_sesion(request, resp, datos)
    return resp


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
    if codigo in ERRORES_SQL:
        detalle = exc.diag.message_primary or str(exc)
        if exc.diag.message_detail:
            detalle += f" ({exc.diag.message_detail})"
    else:  # error inesperado: se registra completo en el servidor, pero al cliente no se le revela el esquema
        logging.getLogger("uvicorn").error("Error de BD %s: %s", codigo, exc)
        detalle = "Error interno de la base de datos"
    return JSONResponse(status_code=status, content={"error": tipo, "detalle": detalle, "sqlstate": codigo})


app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/", include_in_schema=False)
def landing():
    """Página de inicio pública."""
    return FileResponse(STATIC / "landing.html")


@app.get("/login", include_in_schema=False)
def pagina_login():
    """Acceso y registro."""
    return FileResponse(STATIC / "login.html")


@app.get("/app", include_in_schema=False)
def interfaz():
    """Panel de Trazamed (HTML + JS que consume esta misma API). Requiere sesión."""
    return FileResponse(STATIC / "index.html")


@app.get("/api", tags=["Sistema"], summary="Información de la API")
def info_api():
    return {"sistema": "Trazamed", "version": app.version, "documentacion": "/docs", "interfaz": "/app"}


@app.get("/health", tags=["Sistema"], summary="Estado de la API y de la base de datos")
def health():
    fila = consultar_uno("SELECT version() AS postgres, now() AS hora_servidor")
    return {"api": "ok", "base_de_datos": "ok", **fila}
