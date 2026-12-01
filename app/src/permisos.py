"""Control de acceso por rol (RBAC) de Trazamed.

Cada petición se evalúa contra esta matriz antes de llegar al endpoint. Si ninguna regla
coincide, solo el ADMIN puede pasar (denegar por defecto). Además de la matriz hay filtros por
fila en los endpoints: un MEDICO solo ve sus citas y un PACIENTE solo su propia información.

Principio de mínimo privilegio sobre datos sensibles:
* La historia clínica (diagnóstico, observaciones, fórmula completa) solo la leen MEDICO y ADMIN.
* FARMACIA solo ve las fórmulas a dispensar y el inventario, nunca el diagnóstico ni el paciente completo.
* RECEPCION gestiona agenda y datos demográficos, sin acceso a la consulta clínica.
"""
import re

ROLES = {
    "ADMIN": "Administrador",
    "RECEPCION": "Recepción",
    "MEDICO": "Médico",
    "FARMACIA": "Farmacia",
    "PACIENTE": "Paciente",
}

L, E = "GET", ("POST", "PUT", "PATCH")
TODOS = ("RECEPCION", "MEDICO", "FARMACIA", "PACIENTE")

# (métodos, expresión regular de la ruta, roles permitidos). ADMIN siempre puede.
REGLAS = [
    # catálogos y datos básicos
    (("GET",), r"^/(docs|redoc|openapi\.json|api)$", TODOS),
    (("GET",), r"^/especialidades(/\d+)?$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/medicos(/\d+)?$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/medicos/\d+/(turnos-libres|disponibilidad|horarios)$", ("RECEPCION", "MEDICO", "PACIENTE")),
    (("GET",), r"^/medicos/\d+/agenda$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/pacientes(/\d+)?$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/pacientes/\d+/(edad|historial)$", ("RECEPCION", "MEDICO")),
    (("POST",), r"^/pacientes$", ("RECEPCION",)),
    (("PUT", "PATCH"), r"^/pacientes/\d+$", ("RECEPCION",)),
    # agenda
    (("GET",), r"^/citas$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/citas/\d+$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/citas/\d+/auditoria$", ("RECEPCION", "MEDICO")),
    (("POST",), r"^/citas$", ("RECEPCION",)),
    (("POST",), r"^/citas/\d+/(cancelar|inasistencia)$", ("RECEPCION", "MEDICO")),
    # clínico: solo el médico
    (("POST",), r"^/citas/\d+/atender$", ("MEDICO",)),
    (("GET",), r"^/citas/\d+/consulta$", ("MEDICO",)),
    # inventario y farmacia
    (("GET",), r"^/medicamentos(/\d+)?$", ("MEDICO", "FARMACIA")),
    (("POST", "PUT", "PATCH"), r"^/medicamentos(/\d+)?$", ("FARMACIA",)),
    (("GET",), r"^/reportes/inventario$", ("RECEPCION", "MEDICO", "FARMACIA")),
    (("GET",), r"^/farmacia/.*$", ("FARMACIA",)),
    # reportes de agenda
    (("GET",), r"^/reportes/medicos$", ("RECEPCION",)),
    (("GET",), r"^/reportes/(serie-diaria|ocupacion|ocupacion-semana|mapa-calor)$", ("RECEPCION", "MEDICO")),
    (("GET",), r"^/buscar$", ("RECEPCION", "MEDICO")),
    # portal del paciente (solo su información)
    (("GET", "POST"), r"^/portal/.*$", ("PACIENTE",)),
]
_COMPILADAS = [(set(m), re.compile(r), set(r_)) for m, r, r_ in REGLAS]


def permitido(rol: str, metodo: str, ruta: str) -> bool:
    if rol == "ADMIN":
        return True
    ruta = ruta.rstrip("/") or "/"
    return any(metodo in m and rx.match(ruta) and rol in r for m, rx, r in _COMPILADAS)


# Matriz resumida para mostrarla en la vista de administración
MATRIZ = [
    ("Agenda de citas", {"ADMIN": "Total", "RECEPCION": "Crear y cancelar", "MEDICO": "Solo las suyas", "FARMACIA": "—", "PACIENTE": "Solo las suyas"}),
    ("Datos del paciente", {"ADMIN": "Total", "RECEPCION": "Ver y editar", "MEDICO": "Ver", "FARMACIA": "—", "PACIENTE": "Solo los suyos"}),
    ("Historia clínica", {"ADMIN": "Total", "RECEPCION": "—", "MEDICO": "Solo sus consultas", "FARMACIA": "—", "PACIENTE": "Solo la suya"}),
    ("Atender y formular", {"ADMIN": "Total", "RECEPCION": "—", "MEDICO": "Sí", "FARMACIA": "—", "PACIENTE": "—"}),
    ("Fórmulas a dispensar", {"ADMIN": "Total", "RECEPCION": "—", "MEDICO": "—", "FARMACIA": "Sin diagnóstico", "PACIENTE": "—"}),
    ("Inventario de medicamentos", {"ADMIN": "Total", "RECEPCION": "Solo ver", "MEDICO": "Solo ver", "FARMACIA": "Ver y editar", "PACIENTE": "—"}),
    ("Médicos y especialidades", {"ADMIN": "Total", "RECEPCION": "Solo ver", "MEDICO": "Solo ver", "FARMACIA": "—", "PACIENTE": "Directorio"}),
    ("Usuarios, roles y auditoría", {"ADMIN": "Total", "RECEPCION": "—", "MEDICO": "—", "FARMACIA": "—", "PACIENTE": "—"}),
    ("Eliminar registros", {"ADMIN": "Sí", "RECEPCION": "—", "MEDICO": "—", "FARMACIA": "—", "PACIENTE": "—"}),
]
