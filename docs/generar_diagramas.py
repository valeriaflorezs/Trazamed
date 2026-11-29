"""Genera docs/diagrama_er.png y docs/arquitectura.png con matplotlib.

Uso:  python docs/generar_diagramas.py
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

OUT = Path(__file__).parent
ROW = 0.42
W = 4.2
AZUL, AZUL_CLARO, GRIS = "#1f4e79", "#eaf1fb", "#444444"

TABLAS = {
    "especialidad": ((0, 15.6), ["PK id_especialidad", "UK nombre", "descripcion", "valor_consulta"]),
    "medico": ((5.6, 15.6), ["PK id_medico", "UK documento", "nombres", "apellidos", "UK registro_medico",
                              "UK email", "telefono", "FK id_especialidad", "activo"]),
    "horario_medico": ((11.2, 15.6), ["PK id_horario", "FK id_medico", "dia_semana", "hora_inicio", "hora_fin"]),
    "paciente": ((0, 12.6), ["PK id_paciente", "UK tipo_documento", "UK documento", "nombres", "apellidos",
                             "fecha_nacimiento", "sexo", "telefono", "email", "direccion", "fecha_registro"]),
    "cita": ((5.6, 10.6), ["PK id_cita", "FK id_paciente", "FK id_medico", "fecha_hora", "duracion_min",
                           "motivo", "estado", "fecha_creacion"]),
    "auditoria_cita": ((11.2, 12.6), ["PK id_auditoria", "id_cita", "operacion", "estado_anterior", "estado_nuevo",
                                      "fecha_anterior", "fecha_nueva", "usuario_bd", "usuario_app", "fecha_evento"]),
    "pago": ((0, 5.6), ["PK id_pago", "FK/UK id_cita", "valor", "valor_medicamentos", "metodo", "fecha_pago"]),
    "consulta": ((5.6, 5.6), ["PK id_consulta", "FK/UK id_cita", "diagnostico", "observaciones", "fecha_atencion"]),
    "formula_detalle": ((11.2, 7.4), ["PK/FK id_consulta", "PK/FK id_medicamento", "cantidad", "indicaciones"]),
    "medicamento": ((16.8, 7.4), ["PK id_medicamento", "UK nombre", "presentacion", "stock", "stock_minimo",
                                  "precio_unitario"]),
}

# (origen, destino, cardinalidad origen, cardinalidad destino, punteada)
RELACIONES = [
    ("especialidad", "medico", "1", "N", False),
    ("medico", "horario_medico", "1", "N", False),
    ("medico", "cita", "1", "N", False),
    ("paciente", "cita", "1", "N", False),
    ("cita", "consulta", "1", "0..1", False),
    ("cita", "pago", "1", "0..1", False),
    ("consulta", "formula_detalle", "1", "N", False),
    ("medicamento", "formula_detalle", "1", "N", False),
    ("cita", "auditoria_cita", "1", "N", True),
]


def caja(nombre):
    (x, y), cols = TABLAS[nombre]
    h = ROW * (len(cols) + 1)
    return x, y - h, W, h  # x, y_inferior, ancho, alto


def anclas(a, b):
    ax, ay, aw, ah = caja(a)
    bx, by, bw, bh = caja(b)
    acx, acy, bcx, bcy = ax + aw / 2, ay + ah / 2, bx + bw / 2, by + bh / 2
    if bx >= ax + aw:            # b a la derecha
        return (ax + aw, acy), (bx, bcy)
    if bx + bw <= ax:            # b a la izquierda
        return (ax, acy), (bx + bw, bcy)
    if by + bh <= ay:            # b abajo
        return (acx, ay), (bcx, by + bh)
    return (acx, ay + ah), (bcx, by)


def diagrama_er():
    fig, axp = plt.subplots(figsize=(21, 16), dpi=110)
    axp.set_xlim(-0.5, 21.5); axp.set_ylim(1.5, 16.6); axp.axis("off")
    axp.set_title("Trazamed - Diagrama entidad-relación", fontsize=20, color=AZUL, weight="bold")

    for a, b, ca, cb, punteada in RELACIONES:
        (x1, y1), (x2, y2) = anclas(a, b)
        xm = (x1 + x2) / 2
        if abs(y1 - y2) > 0.01 and abs(x1 - x2) > 0.5 and (x1 != x2):
            xs, ys = [x1, xm, xm, x2], [y1, y1, y2, y2]
        else:
            xs, ys = [x1, x2], [y1, y2]
        axp.plot(xs, ys, color=GRIS, lw=1.6, ls="--" if punteada else "-", zorder=1)
        dx = 0.25 if x2 >= x1 else -0.25
        y_src = y1 + 0.15 if abs(x1 - x2) > 0.5 else y1 - 0.4
        axp.text(x1 + (dx if abs(x1 - x2) > 0.5 else 0.15), y_src, ca, fontsize=11, color="#c00000", weight="bold")
        axp.text(x2 - (dx * 2 if abs(x1 - x2) > 0.5 else -0.15), y2 + 0.15, cb, fontsize=11, color="#c00000", weight="bold")

    for nombre, ((x, ytop), cols) in TABLAS.items():
        x0, y0, w, h = caja(nombre)
        axp.add_patch(FancyBboxPatch((x0, y0), w, h, boxstyle="round,pad=0.02", fc="white", ec=AZUL, lw=1.8, zorder=2))
        axp.add_patch(FancyBboxPatch((x0, ytop - ROW), w, ROW, boxstyle="square,pad=0.02", fc=AZUL, ec=AZUL, zorder=3))
        axp.text(x0 + w / 2, ytop - ROW / 2, nombre.upper(), ha="center", va="center", color="white",
                 fontsize=12, weight="bold", zorder=4)
        for i, col in enumerate(cols):
            yy = ytop - ROW * (i + 1.5)
            if i % 2 == 0:
                axp.add_patch(plt.Rectangle((x0, yy - ROW / 2), w, ROW, fc=AZUL_CLARO, ec="none", zorder=2))
            clave, _, campo = col.partition(" ") if col.split(" ")[0] in ("PK", "FK", "UK", "FK/UK", "PK/FK") else ("", "", col)
            axp.text(x0 + 0.12, yy, clave, va="center", fontsize=9, color="#c00000", weight="bold", zorder=4)
            axp.text(x0 + 1.05, yy, campo, va="center", fontsize=10.5, zorder=4)

    axp.text(0, 2.2, "PK = llave primaria   FK = llave foránea   UK = único   ---- = registro automático por trigger",
             fontsize=11, color=GRIS)
    fig.savefig(OUT / "diagrama_er.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)


def arquitectura():
    fig, ax = plt.subplots(figsize=(15, 6.5), dpi=110)
    ax.set_xlim(0, 15); ax.set_ylim(0, 6.5); ax.axis("off")
    ax.set_title("Trazamed - Arquitectura de contenedores", fontsize=18, color=AZUL, weight="bold")

    def bloque(x, y, w, h, titulo, texto, fc):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.08", fc=fc, ec=AZUL, lw=2))
        ax.text(x + w / 2, y + h - 0.35, titulo, ha="center", va="top", fontsize=13, weight="bold", color=AZUL)
        ax.text(x + w / 2, y + h / 2 - 0.25, texto, ha="center", va="center", fontsize=10.5)

    ax.add_patch(FancyBboxPatch((3.6, 0.5), 11.0, 5.0, boxstyle="round,pad=0.1", fc="#f7f9fc", ec=GRIS, lw=1.5, ls="--"))
    ax.text(3.8, 5.25, "docker-compose  ·  red interna sigec_net", fontsize=11, color=GRIS, style="italic")
    bloque(0.2, 2.2, 2.6, 1.9, "Cliente", "Navegador / Swagger\nPostman / curl", "white")
    bloque(4.3, 2.0, 3.8, 2.4, "sigec_api", "Contenedor APP\nPython 3.12 · FastAPI\npsycopg 3 (pool)\npuerto 8000", "#eaf1fb")
    bloque(9.6, 2.0, 4.6, 2.4, "sigec_db", "Contenedor BD · PostgreSQL 16\ntablas · fn_* · sp_* · vw_* · trg_*\nsin puertos expuestos", "#eaf1fb")
    bloque(10.3, 0.65, 3.2, 0.95, "", "Volumen pgdata (persistente)", "#fff4e0")
    bloque(4.6, 0.65, 3.2, 0.95, "", "./sql/01..06 → initdb.d", "#fff4e0")

    flecha = dict(arrowstyle="-|>", lw=2, color=GRIS, mutation_scale=18)
    ax.annotate("", xy=(4.3, 3.2), xytext=(2.85, 3.2), arrowprops=flecha)
    ax.text(3.0, 3.4, "HTTP :8000", fontsize=10)
    ax.annotate("", xy=(9.6, 3.2), xytext=(8.15, 3.2), arrowprops=flecha)
    ax.text(8.15, 3.4, "host db:5432", fontsize=10)
    ax.plot([11.9, 11.9], [1.65, 2.0], color=GRIS, lw=2)
    ax.annotate("", xy=(10.6, 2.0), xytext=(7.85, 1.15), arrowprops=dict(flecha, ls="--"))
    fig.savefig(OUT / "arquitectura.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    diagrama_er()
    arquitectura()
    print("Generados:", OUT / "diagrama_er.png", OUT / "arquitectura.png")
