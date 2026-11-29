-- =====================================================================
-- Trazamed - 04_views.sql : vistas
-- =====================================================================

-- ---------------------------------------------------------------------
-- vw_agenda_detallada  (combina cita + paciente + médico + especialidad + pago)
-- Justificación: es la consulta más usada (agenda del día, historial de un
-- paciente, agenda de un médico). La vista evita repetir 4 JOINs en la API.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_agenda_detallada AS
SELECT
    c.id_cita,
    c.fecha_hora,
    c.fecha_hora + make_interval(mins => c.duracion_min) AS fecha_hora_fin,
    c.duracion_min,
    c.estado,
    c.motivo,
    p.id_paciente,
    p.tipo_documento || ' ' || p.documento                AS documento_paciente,
    p.nombres || ' ' || p.apellidos                       AS paciente,
    fn_edad_paciente(p.id_paciente)                       AS edad_paciente,
    m.id_medico,
    m.nombres || ' ' || m.apellidos                       AS medico,
    e.nombre                                              AS especialidad,
    e.valor_consulta,
    pg.valor                                              AS valor_pagado,
    pg.metodo                                             AS metodo_pago,
    pg.valor_medicamentos                                 AS valor_medicamentos
FROM cita c
JOIN paciente     p  ON p.id_paciente     = c.id_paciente
JOIN medico       m  ON m.id_medico       = c.id_medico
JOIN especialidad e  ON e.id_especialidad = m.id_especialidad
LEFT JOIN pago    pg ON pg.id_cita        = c.id_cita;

-- ---------------------------------------------------------------------
-- vw_resumen_medico
-- Indicadores por médico: citas por estado, porcentaje de inasistencia
-- y total facturado. Justificación: tablero gerencial de la clínica.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_resumen_medico AS
SELECT
    m.id_medico,
    m.nombres || ' ' || m.apellidos                                   AS medico,
    e.nombre                                                          AS especialidad,
    COUNT(c.id_cita)                                                  AS total_citas,
    COUNT(c.id_cita) FILTER (WHERE c.estado = 'PROGRAMADA')           AS programadas,
    COUNT(c.id_cita) FILTER (WHERE c.estado = 'ATENDIDA')             AS atendidas,
    COUNT(c.id_cita) FILTER (WHERE c.estado = 'CANCELADA')            AS canceladas,
    COUNT(c.id_cita) FILTER (WHERE c.estado = 'NO_ASISTIO')           AS inasistencias,
    ROUND(
        100.0 * COUNT(c.id_cita) FILTER (WHERE c.estado = 'NO_ASISTIO')
        / NULLIF(COUNT(c.id_cita) FILTER (WHERE c.estado IN ('ATENDIDA', 'NO_ASISTIO')), 0)
    , 2)                                                              AS pct_inasistencia,
    COALESCE(SUM(pg.valor), 0)::NUMERIC(14,2)                         AS total_facturado
FROM medico m
JOIN especialidad e ON e.id_especialidad = m.id_especialidad
LEFT JOIN cita c    ON c.id_medico = m.id_medico
LEFT JOIN pago pg   ON pg.id_cita  = c.id_cita
GROUP BY m.id_medico, m.nombres, m.apellidos, e.nombre;

-- ---------------------------------------------------------------------
-- vw_inventario_medicamentos
-- Estado del inventario: unidades recetadas y alerta de stock bajo.
-- Justificación: la farmacia necesita saber qué reabastecer.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vw_inventario_medicamentos AS
SELECT
    md.id_medicamento,
    md.nombre,
    md.presentacion,
    md.stock,
    md.stock_minimo,
    COALESCE(SUM(fd.cantidad), 0)                            AS unidades_recetadas,
    CASE WHEN md.stock <= md.stock_minimo THEN 'BAJO' ELSE 'OK' END AS estado_stock
FROM medicamento md
LEFT JOIN formula_detalle fd ON fd.id_medicamento = md.id_medicamento
GROUP BY md.id_medicamento, md.nombre, md.presentacion, md.stock, md.stock_minimo;
