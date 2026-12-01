"""Endpoints por rol: administración de usuarios, farmacia y portal del paciente.

El acceso a cada ruta lo decide la matriz de permisos.py (middleware en main.py). Aquí se aplican
además los filtros por fila: el paciente solo ve lo suyo y la farmacia nunca recibe diagnóstico.
"""
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from . import auth, permisos
from .db import consultar, consultar_uno, ejecutar

Rol = Literal["ADMIN", "RECEPCION", "MEDICO", "FARMACIA", "PACIENTE"]


def _actor(request: Request) -> dict:
    return getattr(request.state, "sesion", None) or {}


# ====================================================================== administración
usuarios = APIRouter(prefix="/usuarios", tags=["Usuarios y roles (solo administrador)"])


class UsuarioNuevo(BaseModel):
    usuario: str = Field(pattern=r"^[a-z0-9_.]{3,30}$")
    nombre: str = Field(min_length=2, max_length=80)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", max_length=120)
    clave: str = Field(min_length=10, max_length=72)
    rol: Rol
    id_medico: Optional[int] = None
    id_paciente: Optional[int] = None


class UsuarioCambio(BaseModel):
    rol: Optional[Rol] = None
    activo: Optional[bool] = None
    desbloquear: Optional[bool] = None
    id_medico: Optional[int] = None
    id_paciente: Optional[int] = None


@usuarios.get("", summary="Usuarios con su rol, estado y vínculo clínico")
def listar_usuarios():
    return consultar(
        """SELECT u.id_usuario, u.usuario, u.nombre, u.email, u.rol, u.activo, u.es_demo, u.fecha_registro, u.ultimo_ingreso,
                  u.intentos_fallidos, (u.bloqueado_hasta > now()) AS bloqueado, u.bloqueado_hasta,
                  u.id_medico, m.nombres || ' ' || m.apellidos AS medico,
                  u.id_paciente, p.nombres || ' ' || p.apellidos AS paciente
           FROM usuario u
           LEFT JOIN medico m ON m.id_medico = u.id_medico
           LEFT JOIN paciente p ON p.id_paciente = u.id_paciente
           ORDER BY u.id_usuario"""
    )


@usuarios.get("/accesos", summary="Registro de accesos y eventos de seguridad (tabla auditoria_acceso)")
def accesos(limit: int = Query(80, ge=1, le=500), accion: Optional[str] = None):
    return consultar(
        "SELECT * FROM auditoria_acceso WHERE (%s::text IS NULL OR accion = %s) ORDER BY id_evento DESC LIMIT %s",
        (accion, accion, limit),
    )


@usuarios.get("/matriz", summary="Matriz de permisos por rol")
def matriz():
    return {"roles": permisos.ROLES, "matriz": [{"modulo": m, "permisos": p} for m, p in permisos.MATRIZ]}


@usuarios.post("", status_code=201, summary="Crear un usuario con un rol")
def crear_usuario(datos: UsuarioNuevo, request: Request):
    if consultar_uno("SELECT 1 FROM usuario WHERE usuario = %s OR lower(email) = lower(%s)", (datos.usuario, datos.email)):
        raise HTTPException(409, "Ya existe un usuario con ese nombre o correo")
    auth.validar_clave(datos.clave, datos.usuario)
    if datos.rol == "MEDICO" and not datos.id_medico:
        raise HTTPException(400, "Un usuario con rol Médico debe vincularse a un médico")
    if datos.rol == "PACIENTE" and not datos.id_paciente:
        raise HTTPException(400, "Un usuario con rol Paciente debe vincularse a un paciente")
    fila = consultar_uno(
        """INSERT INTO usuario (usuario, nombre, email, clave_hash, rol, id_medico, id_paciente)
           VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id_usuario, usuario, rol""",
        (datos.usuario, datos.nombre.strip(), datos.email.strip().lower(), auth.hashear(datos.clave), datos.rol,
         datos.id_medico if datos.rol == "MEDICO" else None, datos.id_paciente if datos.rol == "PACIENTE" else None),
    )
    auth.registrar_acceso(_actor(request).get("nombre"), "ADMIN", "USUARIO_CREADO", f"{fila['usuario']} con rol {fila['rol']}", auth._ip(request))
    return fila


@usuarios.patch("/{id_usuario}", summary="Cambiar rol, estado o vínculo de un usuario")
def cambiar_usuario(id_usuario: int, datos: UsuarioCambio, request: Request):
    actual = consultar_uno("SELECT * FROM usuario WHERE id_usuario = %s", (id_usuario,))
    if not actual:
        raise HTTPException(404, "No existe el usuario")
    yo = _actor(request)
    if id_usuario == yo.get("id") and (datos.rol not in (None, "ADMIN") or datos.activo is False):
        raise HTTPException(400, "No puede quitarse el rol de administrador ni desactivar su propia cuenta")
    if actual["rol"] == "ADMIN" and (datos.rol not in (None, "ADMIN") or datos.activo is False):
        if consultar_uno("SELECT COUNT(*) AS n FROM usuario WHERE rol = 'ADMIN' AND activo AND id_usuario <> %s", (id_usuario,))["n"] == 0:
            raise HTTPException(400, "Debe quedar al menos un administrador activo")
    nuevo_rol = datos.rol or actual["rol"]
    campos = datos.model_dump(exclude_unset=True)
    id_medico = campos.get("id_medico", actual["id_medico"]) if nuevo_rol == "MEDICO" else None
    id_paciente = campos.get("id_paciente", actual["id_paciente"]) if nuevo_rol == "PACIENTE" else None
    if nuevo_rol == "MEDICO" and not id_medico:
        raise HTTPException(400, "Un usuario con rol Médico debe vincularse a un médico")
    if nuevo_rol == "PACIENTE" and not id_paciente:
        raise HTTPException(400, "Un usuario con rol Paciente debe vincularse a un paciente")
    fila = consultar_uno(
        """UPDATE usuario SET rol = %s, activo = %s, id_medico = %s, id_paciente = %s WHERE id_usuario = %s
           RETURNING id_usuario, usuario, rol, activo, id_medico, id_paciente""",
        (nuevo_rol, campos.get("activo", actual["activo"]), id_medico, id_paciente, id_usuario),
    )
    cambios = []
    if campos.get("desbloquear"):
        ejecutar("UPDATE usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = %s", (id_usuario,))
        cambios.append("cuenta desbloqueada")
    if nuevo_rol != actual["rol"]:
        cambios.append(f"rol {actual['rol']} -> {nuevo_rol}")
    if fila["activo"] != actual["activo"]:
        cambios.append("cuenta activada" if fila["activo"] else "cuenta desactivada")
    if (fila["id_medico"], fila["id_paciente"]) != (actual["id_medico"], actual["id_paciente"]):
        cambios.append("vínculo clínico actualizado")
    if cambios:
        accion = "CAMBIO_ROL" if nuevo_rol != actual["rol"] else ("DESBLOQUEO" if campos.get("desbloquear") else "CAMBIO_ESTADO")
        auth.registrar_acceso(yo.get("nombre"), "ADMIN", accion, f"{actual['usuario']}: " + ", ".join(cambios), auth._ip(request))
    return fila


# ====================================================================== farmacia
farmacia = APIRouter(prefix="/farmacia", tags=["Farmacia"])


@farmacia.get("/formulas", summary="Fórmulas a dispensar: sin diagnóstico ni datos clínicos del paciente")
def formulas(limit: int = Query(60, ge=1, le=300)):
    return consultar(
        """
        SELECT co.id_cita, co.fecha_atencion,
               pa.nombres || ' ' || left(pa.apellidos, 1) || '.'      AS paciente,
               pa.tipo_documento || ' ****' || right(pa.documento, 3)                       AS documento,
               m.id_medicamento, m.nombre AS medicamento, m.presentacion,
               fd.cantidad, fd.indicaciones, m.stock, m.stock_minimo,
               m.stock <= m.stock_minimo AS stock_bajo
        FROM formula_detalle fd
        JOIN consulta co    ON co.id_consulta = fd.id_consulta
        JOIN cita ci        ON ci.id_cita = co.id_cita
        JOIN paciente pa    ON pa.id_paciente = ci.id_paciente
        JOIN medicamento m  ON m.id_medicamento = fd.id_medicamento
        ORDER BY co.fecha_atencion DESC, m.nombre
        LIMIT %s
        """,
        (limit,),
    )


# ====================================================================== portal del paciente
portal = APIRouter(prefix="/portal", tags=["Portal del paciente"])


def _paciente(request: Request) -> int:
    id_pac = _actor(request).get("id_paciente")
    if not id_pac:
        raise HTTPException(400, "Su cuenta no está vinculada a un paciente")
    return id_pac


class CitaPaciente(BaseModel):
    id_medico: int
    fecha_hora: datetime
    motivo: Optional[str] = Field(default=None, max_length=255)


@portal.get("/yo", summary="Ficha básica del paciente de la sesión")
def mi_ficha(request: Request):
    return consultar_uno(
        "SELECT id_paciente, nombres, apellidos, tipo_documento, documento, fecha_nacimiento, fn_edad_paciente(id_paciente) AS edad "
        "FROM paciente WHERE id_paciente = %s", (_paciente(request),))


@portal.get("/directorio", summary="Médicos y especialidades para agendar")
def directorio():
    return consultar(
        """SELECT m.id_medico, m.nombres || ' ' || m.apellidos AS medico, e.nombre AS especialidad, e.valor_consulta
           FROM medico m JOIN especialidad e USING (id_especialidad) WHERE m.activo ORDER BY e.nombre, m.apellidos"""
    )


@portal.get("/mis-citas", summary="Citas del paciente")
def mis_citas(request: Request):
    return consultar(
        """SELECT id_cita, fecha_hora, fecha_hora_fin, estado, motivo, medico, especialidad, valor_consulta
           FROM vw_agenda_detallada WHERE id_paciente = %s ORDER BY fecha_hora DESC""", (_paciente(request),))


@portal.get("/mi-historia", summary="Historia clínica propia: diagnósticos y fórmulas")
def mi_historia(request: Request):
    pac = _paciente(request)
    consultas = consultar(
        """SELECT co.id_consulta, co.id_cita, co.fecha_atencion, co.diagnostico, co.observaciones,
                  m.nombres || ' ' || m.apellidos AS medico, e.nombre AS especialidad
           FROM consulta co JOIN cita ci ON ci.id_cita = co.id_cita
           JOIN medico m ON m.id_medico = ci.id_medico JOIN especialidad e USING (id_especialidad)
           WHERE ci.id_paciente = %s ORDER BY co.fecha_atencion DESC""", (pac,))
    for c in consultas:
        c["formula"] = consultar(
            """SELECT md.nombre, md.presentacion, fd.cantidad, fd.indicaciones
               FROM formula_detalle fd JOIN medicamento md USING (id_medicamento) WHERE fd.id_consulta = %s ORDER BY md.nombre""",
            (c["id_consulta"],))
    return consultas


@portal.post("/agendar", status_code=201, summary="El paciente agenda su propia cita (sp_agendar_cita)")
def agendar(datos: CitaPaciente, request: Request):
    res = consultar_uno(
        "CALL sp_agendar_cita(%s, %s, %s, %s, %s, NULL)",
        (_paciente(request), datos.id_medico, datos.fecha_hora, datos.motivo, 30),
    )
    return consultar_uno("SELECT * FROM vw_agenda_detallada WHERE id_cita = %s", (res["p_id_cita"],))


@portal.post("/citas/{id_cita}/cancelar", summary="El paciente cancela una cita propia")
def cancelar(id_cita: int, request: Request):
    cita = consultar_uno("SELECT id_paciente FROM cita WHERE id_cita = %s", (id_cita,))
    if not cita or cita["id_paciente"] != _paciente(request):
        raise HTTPException(404, "No existe esa cita entre sus citas")
    ejecutar("CALL sp_cambiar_estado_cita(%s, 'CANCELADA')", (id_cita,))
    return consultar_uno("SELECT id_cita, estado FROM cita WHERE id_cita = %s", (id_cita,))
