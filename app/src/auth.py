"""Autenticación de Trazamed: registro, inicio de sesión y cookie firmada.

* Contraseñas: PBKDF2-HMAC-SHA256 con sal aleatoria (biblioteca estándar).
* Sesión: cookie HttpOnly firmada con HMAC (SECRET_KEY), sin estado en el servidor.
* Roles: ADMIN, RECEPCION, MEDICO, FARMACIA y PACIENTE (el que se crea al registrarse). Ver permisos.py.
* Protección básica contra fuerza bruta (límite de intentos por IP y usuario).
"""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .db import consultar_uno, ejecutar

log = logging.getLogger("uvicorn")

COOKIE = "trazamed_sesion"
SECRET = (os.getenv("SECRET_KEY") or "").encode()
if not SECRET:
    # Sin SECRET_KEY se deriva una clave estable de las credenciales de la BD (secretas y distintas en cada
    # despliegue): las sesiones sobreviven a los reinicios y nadie puede firmarlas sin conocer esa conexión.
    _base = os.getenv("DATABASE_URL") or os.getenv("DB_PASSWORD") or ""
    SECRET = hashlib.sha256(b"trazamed-sesion|" + _base.encode()).digest() if _base else secrets.token_bytes(32)
    log.warning("SECRET_KEY no definida: se usa una clave derivada de la conexión a la BD. Defina SECRET_KEY en producción.")

REGISTRO_ABIERTO = (os.getenv("REGISTRO_ABIERTO", "true").strip().lower() not in ("0", "false", "no"))
ITER = 600_000  # OWASP 2023 para PBKDF2-HMAC-SHA256; los hashes antiguos (200k) se actualizan al iniciar sesión
DEMO_USUARIO, DEMO_CLAVE = "demo", "Demo2026!"
SESION_CORTA, SESION_LARGA = 8 * 3600, 30 * 24 * 3600

router = APIRouter(prefix="/auth", tags=["Acceso"])


# ------------------------------------------------------------------ hashes
def hashear(clave: str) -> str:
    sal = secrets.token_bytes(16)
    h = hashlib.pbkdf2_hmac("sha256", clave.encode(), sal, ITER)
    return f"pbkdf2_sha256${ITER}${base64.b64encode(sal).decode()}${base64.b64encode(h).decode()}"


def verificar(clave: str, guardado: str) -> bool:
    try:
        _, it, sal, h = guardado.split("$")
        calc = hashlib.pbkdf2_hmac("sha256", clave.encode(), base64.b64decode(sal), int(it))
        return hmac.compare_digest(calc, base64.b64decode(h))
    except Exception:
        return False


HASH_FALSO = hashear(secrets.token_hex(8))  # para igualar tiempos si el usuario no existe


# ------------------------------------------------------------------ cookie firmada
def _firmar(datos: dict) -> str:
    cuerpo = base64.urlsafe_b64encode(json.dumps(datos, separators=(",", ":")).encode()).decode().rstrip("=")
    firma = base64.urlsafe_b64encode(hmac.new(SECRET, cuerpo.encode(), hashlib.sha256).digest()).decode().rstrip("=")
    return f"{cuerpo}.{firma}"


def leer_sesion(request: Request) -> Optional[dict]:
    token = request.cookies.get(COOKIE)
    if not token or "." not in token:
        return None
    cuerpo, firma = token.rsplit(".", 1)
    esperada = base64.urlsafe_b64encode(hmac.new(SECRET, cuerpo.encode(), hashlib.sha256).digest()).decode().rstrip("=")
    if not hmac.compare_digest(firma, esperada):
        return None
    try:
        datos = json.loads(base64.urlsafe_b64decode(cuerpo + "=" * (-len(cuerpo) % 4)))
    except Exception:
        return None
    return datos if datos.get("exp", 0) > time.time() else None


def _abrir_sesion(request: Request, response: Response, u: dict, recordar: bool) -> dict:
    dur = SESION_LARGA if recordar else SESION_CORTA
    publico = {"id": u["id_usuario"], "usuario": u["usuario"], "nombre": u["nombre"], "rol": u["rol"], "demo": u["es_demo"]}
    token = _firmar({**publico, "exp": int(time.time()) + dur})
    seguro = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.set_cookie(COOKIE, token, max_age=dur if recordar else None, httponly=True, samesite="lax", secure=seguro, path="/")
    return publico


# ------------------------------------------------------------------ límite de intentos
# Los contadores viven en PostgreSQL (tabla UNLOGGED) y no en memoria: en la nube pueden correr varias
# instancias de la API y cada una tendría su propio contador, multiplicando el límite real.
_intentos: dict[str, list[float]] = {}  # respaldo en memoria si la BD no responde

DDL_LIMITE = """
CREATE UNLOGGED TABLE IF NOT EXISTS limite_intentos (
    clave    TEXT        NOT NULL,
    momento  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_limite_intentos ON limite_intentos (clave, momento)"""


def _limitar(clave: str, maximo: int, ventana: int) -> None:
    try:
        fila = consultar_uno(
            "SELECT count(*) AS n FROM limite_intentos WHERE clave = %s AND momento > now() - make_interval(secs => %s)",
            (clave, ventana),
        )
        if fila["n"] >= maximo:
            raise HTTPException(429, "Demasiados intentos. Espere unos minutos e intente de nuevo.")
        ejecutar("INSERT INTO limite_intentos (clave) VALUES (%s)", (clave,))
        if secrets.randbelow(50) == 0:  # limpieza ocasional
            ejecutar("DELETE FROM limite_intentos WHERE momento < now() - interval '1 hour'")
    except HTTPException:
        raise
    except Exception:  # BD caída o tabla ausente: no dejar la app sin límite
        ahora = time.time()
        if len(_intentos) > 5000:
            for k in [k for k, v in _intentos.items() if not v or ahora - v[-1] > 3600]:
                _intentos.pop(k, None)
        lista = [t for t in _intentos.get(clave, []) if ahora - t < ventana]
        if len(lista) >= maximo:
            raise HTTPException(429, "Demasiados intentos. Espere unos minutos e intente de nuevo.")
        lista.append(ahora)
        _intentos[clave] = lista


def _olvidar(clave: str) -> None:
    _intentos.pop(clave, None)
    try:
        ejecutar("DELETE FROM limite_intentos WHERE clave = %s", (clave,))
    except Exception:
        pass


def _ip(request: Request) -> str:
    # El proxy de la nube AÑADE la IP real al final de X-Forwarded-For; lo que viene antes lo escribe el cliente
    # y se puede falsificar (usarlo permitía saltarse el límite de intentos).
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[-1].strip()
    return request.client.host if request.client else "?"


# ------------------------------------------------------------------ modelos
class Registro(BaseModel):
    tipo_documento: Literal["CC", "TI", "CE", "PA", "RC"] = "CC"
    documento: str = Field(pattern=r"^[A-Za-z0-9]{4,20}$", description="Documento de identidad del paciente")
    fecha_nacimiento: date
    nombre: str = Field(min_length=2, max_length=80)
    usuario: str = Field(pattern=r"^[a-z0-9_.]{3,30}$", description="3-30 caracteres: minúsculas, números, punto o guion bajo")
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", max_length=120)
    clave: str = Field(min_length=8, max_length=72)
    recordar: bool = False


class Ingreso(BaseModel):
    usuario: str = Field(min_length=1, max_length=60)
    clave: str = Field(min_length=1, max_length=72)
    recordar: bool = False


# ------------------------------------------------------------------ arranque
DDL_USUARIO = """
CREATE TABLE IF NOT EXISTS usuario (
    id_usuario     SERIAL       PRIMARY KEY,
    usuario        VARCHAR(30)  NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9_.]{3,30}$'),
    nombre         VARCHAR(80)  NOT NULL,
    email          VARCHAR(120) NOT NULL UNIQUE,
    clave_hash     TEXT         NOT NULL,
    rol            VARCHAR(10)  NOT NULL DEFAULT 'PACIENTE',
    es_demo        BOOLEAN      NOT NULL DEFAULT FALSE,
    fecha_registro TIMESTAMP    NOT NULL DEFAULT now(),
    ultimo_ingreso TIMESTAMP,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    id_medico      INT          REFERENCES medico (id_medico) ON DELETE SET NULL,
    id_paciente    INT          REFERENCES paciente (id_paciente) ON DELETE SET NULL
)"""  # mismo DDL que sql/07_usuarios.sql (la imagen de la API no incluye la carpeta sql en docker-compose)

DDL_ROLES = """
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS id_medico INT REFERENCES medico (id_medico) ON DELETE SET NULL;
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS id_paciente INT REFERENCES paciente (id_paciente) ON DELETE SET NULL;
ALTER TABLE usuario DROP CONSTRAINT IF EXISTS usuario_rol_check;
UPDATE usuario SET rol = 'RECEPCION' WHERE rol = 'OPERADOR';
ALTER TABLE usuario ADD CONSTRAINT usuario_rol_check CHECK (rol IN ('ADMIN', 'RECEPCION', 'MEDICO', 'FARMACIA', 'PACIENTE'));
CREATE TABLE IF NOT EXISTS auditoria_acceso (
    id_evento  SERIAL       PRIMARY KEY,
    fecha      TIMESTAMP    NOT NULL DEFAULT now(),
    usuario    VARCHAR(80),
    rol        VARCHAR(10),
    accion     VARCHAR(40)  NOT NULL,
    detalle    VARCHAR(300),
    ip         VARCHAR(60)
);
CREATE INDEX IF NOT EXISTS ix_auditoria_acceso_fecha ON auditoria_acceso (fecha DESC);
"""

# cuentas de demostración: (usuario, nombre, clave, rol, vínculo)
DEMOS = [
    ("recepcion", "Laura Gómez", "Recepcion2026!", "RECEPCION", None),
    ("medico", "Dr. Andrés Rojas", "Medico2026!", "MEDICO", "medico"),
    ("farmacia", "Mateo Quintero", "Farmacia2026!", "FARMACIA", None),
    ("paciente", "Paciente Demo", "Paciente2026!", "PACIENTE", "paciente"),
]


def asegurar_usuarios() -> None:
    """Crea/actualiza las tablas de acceso (también en bases ya existentes) y las cuentas de demostración."""
    ejecutar(DDL_USUARIO)
    for sentencia in DDL_LIMITE.split(";\n"):
        ejecutar(sentencia)
    for sentencia in DDL_ROLES.split(";\n"):
        if sentencia.strip():
            ejecutar(sentencia)
    if not consultar_uno("SELECT 1 FROM usuario WHERE usuario = %s", (DEMO_USUARIO,)):
        ejecutar(
            "INSERT INTO usuario (usuario, nombre, email, clave_hash, rol, es_demo) VALUES (%s, %s, %s, %s, 'ADMIN', TRUE)",
            (DEMO_USUARIO, "Camila Demo", "demo@trazamed.demo", hashear(DEMO_CLAVE)),
        )
    else:
        ejecutar("UPDATE usuario SET nombre = 'Camila Demo', email = 'demo@trazamed.demo' WHERE usuario = %s AND es_demo", (DEMO_USUARIO,))
    ejecutar("DELETE FROM usuario WHERE usuario = 'auxiliar'")  # cuenta de una versión anterior
    med = consultar_uno("SELECT id_medico, nombres || ' ' || apellidos AS n FROM medico WHERE activo ORDER BY id_medico LIMIT 1")
    pac = consultar_uno("SELECT id_paciente, nombres || ' ' || apellidos AS n FROM paciente ORDER BY id_paciente LIMIT 1")
    for usuario, nombre, clave, rol, vinculo in DEMOS:
        id_med = med["id_medico"] if vinculo == "medico" and med else None
        id_pac = pac["id_paciente"] if vinculo == "paciente" and pac else None
        if vinculo == "medico" and med:
            nombre = "Dr. " + med["n"]
        if vinculo == "paciente" and pac:
            nombre = pac["n"]
        if not consultar_uno("SELECT 1 FROM usuario WHERE usuario = %s", (usuario,)):
            ejecutar(
                """INSERT INTO usuario (usuario, nombre, email, clave_hash, rol, es_demo, id_medico, id_paciente)
                   VALUES (%s, %s, %s, %s, %s, TRUE, %s, %s)""",
                (usuario, nombre, f"{usuario}@trazamed.demo", hashear(clave), rol, id_med, id_pac),
            )
        else:
            ejecutar("UPDATE usuario SET nombre = %s, rol = %s, id_medico = %s, id_paciente = %s, activo = TRUE WHERE usuario = %s",
                     (nombre, rol, id_med, id_pac, usuario))


def usuario_vigente(id_usuario: int) -> Optional[dict]:
    """Datos actuales del usuario en la BD (el rol y el estado se revisan en cada petición)."""
    return consultar_uno(
        "SELECT id_usuario, usuario, nombre, rol, es_demo, activo, id_medico, id_paciente FROM usuario WHERE id_usuario = %s",
        (id_usuario,),
    )


def registrar_acceso(usuario: Optional[str], rol: Optional[str], accion: str, detalle: str = "", ip: str = "") -> None:
    try:
        ejecutar("INSERT INTO auditoria_acceso (usuario, rol, accion, detalle, ip) VALUES (%s, %s, %s, %s, %s)",
                 (usuario, rol, accion, detalle[:300], ip[:60]))
    except Exception:  # la auditoría de accesos nunca debe tumbar una petición
        log.exception("No se pudo registrar el evento de acceso")


# ------------------------------------------------------------------ endpoints
@router.post("/registro", status_code=201, summary="Crear cuenta de paciente")
def registro(datos: Registro, request: Request, response: Response):
    if not REGISTRO_ABIERTO:
        raise HTTPException(403, "El registro de cuentas nuevas está deshabilitado. Solicite acceso al administrador.")
    _limitar("reg:" + _ip(request), 10, 3600)
    if consultar_uno("SELECT 1 FROM usuario WHERE usuario = %s", (datos.usuario,)):
        raise HTTPException(409, "Ese nombre de usuario ya está en uso")
    if consultar_uno("SELECT 1 FROM usuario WHERE lower(email) = lower(%s)", (datos.email,)):
        raise HTTPException(409, "Ya existe una cuenta con ese correo")
    # Se vincula con la ficha del paciente (mismo documento y fecha de nacimiento) o se crea una nueva.
    pac = consultar_uno("SELECT * FROM paciente WHERE tipo_documento = %s AND documento = %s", (datos.tipo_documento, datos.documento))
    if pac:
        if pac["fecha_nacimiento"] != datos.fecha_nacimiento:
            raise HTTPException(400, "El documento ya existe y la fecha de nacimiento no coincide")
        if consultar_uno("SELECT 1 FROM usuario WHERE id_paciente = %s", (pac["id_paciente"],)):
            raise HTTPException(409, "Ese paciente ya tiene una cuenta")
    else:
        partes = datos.nombre.strip().split(" ", 1)
        pac = consultar_uno(
            """INSERT INTO paciente (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, email)
               VALUES (%s, %s, %s, %s, %s, %s) RETURNING *""",
            (datos.tipo_documento, datos.documento, partes[0], partes[1] if len(partes) > 1 else "-", datos.fecha_nacimiento, datos.email.strip().lower()),
        )
    u = consultar_uno(
        """INSERT INTO usuario (usuario, nombre, email, clave_hash, rol, id_paciente, ultimo_ingreso)
           VALUES (%s, %s, %s, %s, 'PACIENTE', %s, now()) RETURNING *""",
        (datos.usuario, datos.nombre.strip(), datos.email.strip().lower(), hashear(datos.clave), pac["id_paciente"]),
    )
    registrar_acceso(u["nombre"], "PACIENTE", "REGISTRO", "Cuenta de paciente creada", _ip(request))
    return _abrir_sesion(request, response, u, datos.recordar)


@router.post("/login", summary="Iniciar sesión")
def login(datos: Ingreso, request: Request, response: Response):
    nombre = datos.usuario.strip().lower()
    _limitar(f"login:{_ip(request)}:{nombre}", 6, 300)
    if nombre != DEMO_USUARIO:  # la clave de la demo es pública: no hay nada que forzar y así nadie puede bloquearla
        _limitar(f"login-usuario:{nombre}", 30, 900)  # tope global por cuenta (ataques distribuidos)
    u = consultar_uno("SELECT * FROM usuario WHERE usuario = %s OR lower(email) = %s", (nombre, nombre))
    ok = verificar(datos.clave, u["clave_hash"] if u else HASH_FALSO)
    if not (u and ok):
        registrar_acceso(nombre, None, "LOGIN_FALLIDO", "Usuario o contraseña incorrectos", _ip(request))
        raise HTTPException(401, "Usuario o contraseña incorrectos")
    if not u["activo"]:
        registrar_acceso(u["nombre"], u["rol"], "LOGIN_BLOQUEADO", "Cuenta desactivada", _ip(request))
        raise HTTPException(403, "Su cuenta está desactivada. Comuníquese con el administrador.")
    ejecutar("UPDATE usuario SET ultimo_ingreso = now() WHERE id_usuario = %s", (u["id_usuario"],))
    if f"${ITER}$" not in u["clave_hash"]:  # hash con menos iteraciones: se actualiza con la clave que acaba de validarse
        ejecutar("UPDATE usuario SET clave_hash = %s WHERE id_usuario = %s", (hashear(datos.clave), u["id_usuario"]))
    _olvidar(f"login:{_ip(request)}:{nombre}")
    registrar_acceso(u["nombre"], u["rol"], "LOGIN", "Inicio de sesión", _ip(request))
    return _abrir_sesion(request, response, u, datos.recordar)


@router.post("/logout", summary="Cerrar sesión")
def logout(request: Request, response: Response):
    # Mismos atributos con que se creó el cookie: los navegadores móviles ignoran
    # el borrado de un cookie Secure si el Set-Cookie de borrado no es también Secure.
    seguro = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.delete_cookie(COOKIE, path="/", secure=seguro, httponly=True, samesite="lax")
    response.headers["Cache-Control"] = "no-store"
    return {"ok": True}


@router.get("/yo", summary="Usuario de la sesión actual (rol vigente en la BD)")
def yo(request: Request):
    s = leer_sesion(request)
    if not s:
        raise HTTPException(401, "Sin sesión")
    u = usuario_vigente(s["id"])
    if not u or not u["activo"]:
        raise HTTPException(401, "Sesión no válida")
    return {"id": u["id_usuario"], "usuario": u["usuario"], "nombre": u["nombre"], "rol": u["rol"], "demo": u["es_demo"],
            "id_medico": u["id_medico"], "id_paciente": u["id_paciente"]}


@router.get("/estadisticas", summary="Cifras públicas para la página de inicio")
def estadisticas():
    return consultar_uno(
        """SELECT (SELECT COUNT(*) FROM paciente) AS pacientes, (SELECT COUNT(*) FROM medico WHERE activo) AS medicos,
                  (SELECT COUNT(*) FROM cita) AS citas, (SELECT COUNT(*) FROM cita WHERE estado = 'ATENDIDA') AS atendidas"""
    )


@router.get("/publico", summary="Especialidades y equipo médico para la página de inicio")
def publico():
    """Datos no sensibles (sin documentos ni contactos) para la landing."""
    from .db import consultar
    return {
        "especialidades": consultar(
            """SELECT e.nombre, e.descripcion, COUNT(m.id_medico) FILTER (WHERE m.activo) AS medicos
               FROM especialidad e LEFT JOIN medico m USING (id_especialidad)
               GROUP BY e.id_especialidad, e.nombre, e.descripcion ORDER BY e.id_especialidad"""),
        "medicos": consultar(
            """SELECT m.nombres || ' ' || m.apellidos AS nombre, e.nombre AS especialidad,
                      COUNT(c.id_cita) FILTER (WHERE c.estado = 'ATENDIDA') AS atendidas
               FROM medico m JOIN especialidad e USING (id_especialidad)
               LEFT JOIN cita c ON c.id_medico = m.id_medico
               WHERE m.activo GROUP BY m.id_medico, e.nombre ORDER BY m.id_medico LIMIT 10"""),
    }
