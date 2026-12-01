"""Endpoints de la API Trazamed.

* CRUD de catálogos generado con crear_router_crud.
* Endpoints que consumen la lógica programada en la BD:
  funciones (fn_*), procedimientos (sp_*), vistas (vw_*) y la tabla de
  auditoría que llena el trigger trg_auditoria_cita.
"""
from datetime import date, datetime
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from psycopg.types.json import Jsonb

from .crud import crear_router_crud
from .db import consultar, consultar_uno, ejecutar
from .schemas import AtencionCita, CitaNueva, Especialidad, Horario, Medicamento, Medico, Paciente

# ------------------------------------------------------------------ CRUD
especialidades = crear_router_crud(
    prefijo="especialidades", tabla="especialidad", pk="id_especialidad",
    modelo=Especialidad, etiqueta="Especialidades",
)
medicos = crear_router_crud(
    prefijo="medicos", tabla="medico", pk="id_medico",
    modelo=Medico, etiqueta="Médicos",
)
pacientes = crear_router_crud(
    prefijo="pacientes", tabla="paciente", pk="id_paciente",
    modelo=Paciente, etiqueta="Pacientes",
)
medicamentos = crear_router_crud(
    prefijo="medicamentos", tabla="medicamento", pk="id_medicamento",
    modelo=Medicamento, etiqueta="Medicamentos",
)
horarios = crear_router_crud(
    prefijo="horarios", tabla="horario_medico", pk="id_horario",
    modelo=Horario, etiqueta="Horarios", orden="id_medico",
)


@medicos.post("/con-horario", status_code=201,
              summary="Alta de médico + horario L-V en una transacción (sp_registrar_medico)")
def registrar_medico(datos: Medico):
    fila = consultar_uno(
        "CALL sp_registrar_medico(%s, %s, %s, %s, %s, %s, %s, NULL)",
        (datos.documento, datos.nombres, datos.apellidos, datos.registro_medico,
         datos.email, datos.telefono, datos.id_especialidad),
    )
    return consultar_uno("SELECT * FROM medico WHERE id_medico = %s", (fila["p_id_medico"],))


# ------------------------------------------------- Pacientes: función + vista
@pacientes.get("/{id_}/edad", summary="Edad del paciente (función fn_edad_paciente)")
def edad_paciente(id_: int):
    return consultar_uno("SELECT %s AS id_paciente, fn_edad_paciente(%s) AS edad", (id_, id_))


@pacientes.get("/{id_}/historial", summary="Historial de citas del paciente (vista vw_agenda_detallada)")
def historial_paciente(id_: int):
    return consultar(
        "SELECT * FROM vw_agenda_detallada WHERE id_paciente = %s ORDER BY fecha_hora DESC", (id_,)
    )


# --------------------------------------------------- Médicos: funciones + vista
@medicos.get("/{id_}/disponibilidad", summary="¿Está disponible? (función fn_medico_disponible)")
def disponibilidad(
    id_: int,
    fecha_hora: datetime = Query(..., examples=["2026-12-07T10:00:00"]),
    duracion_min: int = Query(30, ge=10, le=120),
):
    fila = consultar_uno(
        "SELECT fn_medico_disponible(%s, %s, %s) AS disponible", (id_, fecha_hora, duracion_min)
    )
    return {"id_medico": id_, "fecha_hora": fecha_hora, "duracion_min": duracion_min, **fila}


@medicos.get("/{id_}/turnos-libres", summary="Turnos de 30 min libres en un día (usa fn_medico_disponible)")
def turnos_libres(id_: int, fecha: date = Query(..., examples=["2026-12-07"])):
    filas = consultar(
        """
        SELECT s AS fecha_hora
        FROM horario_medico h,
             generate_series(%(f)s::date + h.hora_inicio,
                             %(f)s::date + h.hora_fin - INTERVAL '30 minutes',
                             INTERVAL '30 minutes') AS s
        WHERE h.id_medico = %(id)s
          AND h.dia_semana = EXTRACT(ISODOW FROM %(f)s::date)
          AND s > now()
          AND fn_medico_disponible(%(id)s, s, 30)
        ORDER BY s
        """,
        {"id": id_, "f": fecha},
    )
    return {"id_medico": id_, "fecha": fecha, "turnos": [f["fecha_hora"] for f in filas]}


@medicos.get("/{id_}/facturado", summary="Total facturado en un rango (función fn_total_facturado)")
def facturado(id_: int, desde: date, hasta: date):
    fila = consultar_uno("SELECT fn_total_facturado(%s, %s, %s) AS total", (id_, desde, hasta))
    return {"id_medico": id_, "desde": desde, "hasta": hasta, **fila}


@medicos.get("/{id_}/agenda", summary="Agenda del médico (vista vw_agenda_detallada)")
def agenda_medico(id_: int, request: Request, desde: Optional[date] = None, hasta: Optional[date] = None):
    _validar_medico(request, id_)
    return consultar(
        """
        SELECT * FROM vw_agenda_detallada
        WHERE id_medico = %s
          AND (%s::date IS NULL OR fecha_hora::date >= %s::date)
          AND (%s::date IS NULL OR fecha_hora::date <= %s::date)
        ORDER BY fecha_hora
        """,
        (id_, desde, desde, hasta, hasta),
    )


@medicos.get("/{id_}/horarios", summary="Horario semanal del médico")
def horarios_medico(id_: int):
    return consultar(
        "SELECT * FROM horario_medico WHERE id_medico = %s ORDER BY dia_semana, hora_inicio", (id_,)
    )


# ------------------------------------------------------------------ Citas
citas = APIRouter(prefix="/citas", tags=["Citas"])


def _sesion(request: Request) -> dict:
    return getattr(request.state, "sesion", None) or {}


def _validar_medico(request: Request, id_medico: int) -> None:
    """Filtro por fila: un MEDICO solo accede a las citas que son suyas."""
    s = _sesion(request)
    if s.get("rol") == "MEDICO" and s.get("id_medico") != id_medico:
        raise HTTPException(status_code=403, detail="Esta cita pertenece a otro médico")


def _cita_o_404(id_cita: int) -> dict:
    fila = consultar_uno("SELECT * FROM vw_agenda_detallada WHERE id_cita = %s", (id_cita,))
    if not fila:
        raise HTTPException(status_code=404, detail=f"No existe la cita {id_cita}")
    return fila


def _cita_propia(request: Request, id_cita: int) -> dict:
    fila = _cita_o_404(id_cita)
    _validar_medico(request, fila["id_medico"])
    return fila

EstadoCita = Literal["PROGRAMADA", "ATENDIDA", "CANCELADA", "NO_ASISTIO"]


@citas.get("", summary="Agenda general con filtros (vista vw_agenda_detallada)")
def listar_citas(
    request: Request,
    estado: Optional[EstadoCita] = None,
    id_medico: Optional[int] = None,
    id_paciente: Optional[int] = None,
    desde: Optional[date] = None,
    hasta: Optional[date] = None,
):
    s = _sesion(request)
    if s.get("rol") == "MEDICO":  # un médico solo ve su propia agenda
        id_medico = s.get("id_medico") or -1
    return consultar(
        """
        SELECT * FROM vw_agenda_detallada
        WHERE (%(estado)s::text IS NULL OR estado = %(estado)s)
          AND (%(med)s::int     IS NULL OR id_medico = %(med)s)
          AND (%(pac)s::int     IS NULL OR id_paciente = %(pac)s)
          AND (%(desde)s::date  IS NULL OR fecha_hora::date >= %(desde)s)
          AND (%(hasta)s::date  IS NULL OR fecha_hora::date <= %(hasta)s)
        ORDER BY fecha_hora
        """,
        {"estado": estado, "med": id_medico, "pac": id_paciente, "desde": desde, "hasta": hasta},
    )


@citas.get("/{id_cita}", summary="Detalle de una cita (vista vw_agenda_detallada)")
def obtener_cita(id_cita: int, request: Request):
    return _cita_propia(request, id_cita)


@citas.post("", status_code=201, summary="Agendar cita (procedimiento sp_agendar_cita)")
def agendar_cita(datos: CitaNueva):
    res = consultar_uno(
        "CALL sp_agendar_cita(%s, %s, %s, %s, %s, NULL)",
        (datos.id_paciente, datos.id_medico, datos.fecha_hora, datos.motivo, datos.duracion_min),
    )
    return _cita_o_404(res["p_id_cita"])


@citas.post("/{id_cita}/atender", summary="Atender cita: consulta + fórmula + pago (sp_atender_cita)")
def atender_cita(id_cita: int, datos: AtencionCita, request: Request):
    _cita_propia(request, id_cita)
    res = consultar_uno(
        "CALL sp_atender_cita(%s, %s, %s, %s, %s, NULL)",
        (
            id_cita,
            datos.diagnostico,
            datos.observaciones,
            Jsonb([m.model_dump() for m in datos.medicamentos]),
            datos.metodo_pago,
        ),
    )
    return {"cita": _cita_o_404(id_cita), **_consulta_de(id_cita), "id_consulta": res["p_id_consulta"]}


@citas.post("/{id_cita}/cancelar", summary="Cancelar cita (sp_cambiar_estado_cita)")
def cancelar_cita(id_cita: int, request: Request):
    _cita_propia(request, id_cita)
    ejecutar("CALL sp_cambiar_estado_cita(%s, 'CANCELADA')", (id_cita,))
    return _cita_o_404(id_cita)


@citas.post("/{id_cita}/inasistencia", summary="Marcar inasistencia (sp_cambiar_estado_cita)")
def marcar_inasistencia(id_cita: int, request: Request):
    _cita_propia(request, id_cita)
    ejecutar("CALL sp_cambiar_estado_cita(%s, 'NO_ASISTIO')", (id_cita,))
    return _cita_o_404(id_cita)


@citas.get("/{id_cita}/consulta", summary="Consulta y fórmula médica de una cita atendida")
def consulta_de_cita(id_cita: int, request: Request):
    _cita_propia(request, id_cita)
    return _consulta_de(id_cita)


def _consulta_de(id_cita: int) -> dict:
    consulta = consultar_uno("SELECT * FROM consulta WHERE id_cita = %s", (id_cita,))
    if not consulta:
        raise HTTPException(status_code=404, detail=f"La cita {id_cita} no tiene consulta registrada")
    formula = consultar(
        """
        SELECT fd.id_medicamento, m.nombre, m.presentacion, fd.cantidad, fd.indicaciones
        FROM formula_detalle fd
        JOIN medicamento m ON m.id_medicamento = fd.id_medicamento
        WHERE fd.id_consulta = %s
        ORDER BY m.nombre
        """,
        (consulta["id_consulta"],),
    )
    return {"consulta": consulta, "formula": formula}


@citas.get("/{id_cita}/auditoria", summary="Historial de cambios (tabla llenada por trg_auditoria_cita)")
def auditoria_cita(id_cita: int, request: Request):
    _cita_propia(request, id_cita)
    return consultar(
        "SELECT * FROM auditoria_cita WHERE id_cita = %s ORDER BY fecha_evento, id_auditoria", (id_cita,)
    )


# ------------------------------------------------------------------ Reportes
reportes = APIRouter(prefix="/reportes", tags=["Reportes"])


@reportes.get("/medicos", summary="Indicadores por médico (vista vw_resumen_medico)")
def resumen_medicos():
    return consultar("SELECT * FROM vw_resumen_medico ORDER BY total_facturado DESC")


@reportes.get("/inventario", summary="Inventario y alertas de stock (vista vw_inventario_medicamentos)")
def inventario(solo_bajo: bool = False):
    return consultar(
        "SELECT * FROM vw_inventario_medicamentos WHERE (NOT %s OR estado_stock = 'BAJO') ORDER BY nombre",
        (solo_bajo,),
    )


@reportes.get("/auditoria", summary="Últimos eventos de auditoría de citas")
def auditoria_general(limit: int = Query(50, ge=1, le=500)):
    return consultar("SELECT * FROM auditoria_cita ORDER BY id_auditoria DESC LIMIT %s", (limit,))


@reportes.get("/serie-diaria", summary="Citas por día y estado (vista vw_agenda_detallada)")
def serie_diaria(atras: int = Query(14, ge=0, le=90), adelante: int = Query(14, ge=0, le=90)):
    return consultar(
        """
        SELECT d::date AS dia,
               COUNT(a.id_cita)                                  AS total,
               COUNT(a.id_cita) FILTER (WHERE a.estado = 'ATENDIDA')   AS atendidas,
               COUNT(a.id_cita) FILTER (WHERE a.estado = 'PROGRAMADA') AS programadas,
               COUNT(a.id_cita) FILTER (WHERE a.estado = 'CANCELADA')  AS canceladas,
               COUNT(a.id_cita) FILTER (WHERE a.estado = 'NO_ASISTIO') AS inasistencias,
               COALESCE(SUM(a.valor_pagado), 0)                  AS facturado
        FROM generate_series(CURRENT_DATE - %s, CURRENT_DATE + %s, INTERVAL '1 day') AS d
        LEFT JOIN vw_agenda_detallada a ON a.fecha_hora::date = d::date
        GROUP BY d ORDER BY d
        """,
        (atras, adelante),
    )


@reportes.get("/ocupacion", summary="Ocupación por especialidad y por método de pago")
def ocupacion():
    return {
        "por_especialidad": consultar(
            """SELECT especialidad, COUNT(*) AS citas,
                      COALESCE(SUM(valor_pagado), 0) AS facturado
               FROM vw_agenda_detallada GROUP BY especialidad ORDER BY facturado DESC"""
        ),
        "por_metodo": consultar(
            """SELECT metodo_pago AS metodo, COUNT(*) AS pagos, SUM(valor_pagado) AS total
               FROM vw_agenda_detallada WHERE metodo_pago IS NOT NULL
               GROUP BY metodo_pago ORDER BY total DESC"""
        ),
    }


@reportes.get("/ocupacion-semana", summary="Ocupación de la agenda por médico en los próximos 7 días")
def ocupacion_semana():
    return consultar(
        """
        WITH dias AS (SELECT d::date AS dia FROM generate_series(CURRENT_DATE, CURRENT_DATE + 6, INTERVAL '1 day') AS d),
        cap AS (
            SELECT m.id_medico, m.nombres || ' ' || m.apellidos AS medico, e.nombre AS especialidad,
                   SUM(ROUND(EXTRACT(EPOCH FROM (h.hora_fin - h.hora_inicio)) / 1800))::int AS turnos
            FROM medico m
            JOIN especialidad e ON e.id_especialidad = m.id_especialidad
            JOIN dias d ON TRUE
            JOIN horario_medico h ON h.id_medico = m.id_medico AND h.dia_semana = EXTRACT(ISODOW FROM d.dia)
            WHERE m.activo GROUP BY m.id_medico, m.nombres, m.apellidos, e.nombre
        ),
        oc AS (
            SELECT c.id_medico, SUM(c.duracion_min / 30.0) AS ocupados
            FROM cita c
            WHERE c.estado = 'PROGRAMADA' AND c.fecha_hora::date BETWEEN CURRENT_DATE AND CURRENT_DATE + 6
            GROUP BY c.id_medico
        )
        SELECT cap.id_medico, cap.medico, cap.especialidad, cap.turnos,
               COALESCE(oc.ocupados, 0)::numeric(8,1) AS ocupados,
               ROUND(100 * COALESCE(oc.ocupados, 0) / NULLIF(cap.turnos, 0), 1) AS pct
        FROM cap LEFT JOIN oc USING (id_medico) ORDER BY pct DESC NULLS LAST, cap.medico
        """
    )


@reportes.get("/mapa-calor", summary="Citas por día de la semana y hora (horas pico)")
def mapa_calor():
    return consultar(
        """SELECT EXTRACT(ISODOW FROM fecha_hora)::int AS dow, EXTRACT(HOUR FROM fecha_hora)::int AS hora, COUNT(*)::int AS total
           FROM vw_agenda_detallada WHERE estado <> 'CANCELADA' GROUP BY 1, 2 ORDER BY 1, 2"""
    )


buscar = APIRouter(prefix="/buscar", tags=["Búsqueda"])


@buscar.get("", summary="Búsqueda global (pacientes, médicos y citas)")
def buscar_global(q: str = Query(..., min_length=2, max_length=60)):
    # búsqueda sin tildes ni mayúsculas ("gomez" encuentra "Gómez")
    sin = lambda col: f"translate(lower({col}), 'áéíóúüñ', 'aeiouun')"
    like = "%" + q.lower().translate(str.maketrans("áéíóúüñ", "aeiouun")) + "%"
    return {
        "pacientes": consultar(
            """SELECT id_paciente, nombres || ' ' || apellidos AS nombre, tipo_documento || ' ' || documento AS doc
               FROM paciente WHERE """ + sin("nombres || ' ' || apellidos || ' ' || documento") + """ LIKE %s
               ORDER BY apellidos LIMIT 6""", (like,)),
        "medicos": consultar(
            """SELECT m.id_medico, m.nombres || ' ' || m.apellidos AS nombre, e.nombre AS especialidad
               FROM medico m JOIN especialidad e USING (id_especialidad)
               WHERE """ + sin("m.nombres || ' ' || m.apellidos || ' ' || e.nombre") + """ LIKE %s
               ORDER BY m.apellidos LIMIT 6""", (like,)),
        "citas": consultar(
            """SELECT id_cita, fecha_hora, paciente, medico, estado FROM vw_agenda_detallada
               WHERE """ + sin("paciente || ' ' || medico || ' ' || COALESCE(motivo, '')") + """ LIKE %s
               ORDER BY fecha_hora DESC LIMIT 6""", (like,)),
    }


todos = [especialidades, medicos, pacientes, medicamentos, horarios, citas, reportes, buscar]
