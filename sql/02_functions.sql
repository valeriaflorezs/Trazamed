-- =====================================================================
-- Trazamed - 02_functions.sql : funciones definidas en la base de datos
-- =====================================================================

-- ---------------------------------------------------------------------
-- fn_edad_paciente
-- Calcula la edad actual de un paciente en años cumplidos.
-- Justificación: la edad cambia con el tiempo, así que no se almacena
-- (evita datos derivados desactualizados); se calcula a partir de la fecha de nacimiento.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_edad_paciente(p_id_paciente INT)
RETURNS INT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_fecha_nac DATE;
BEGIN
    SELECT fecha_nacimiento INTO v_fecha_nac
    FROM paciente
    WHERE id_paciente = p_id_paciente;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El paciente % no existe', p_id_paciente
            USING ERRCODE = 'P0002';
    END IF;

    RETURN EXTRACT(YEAR FROM age(CURRENT_DATE, v_fecha_nac))::INT;
END;
$$;

-- ---------------------------------------------------------------------
-- fn_medico_disponible
-- Devuelve TRUE si el médico puede atender una cita que empieza en
-- p_fecha_hora y dura p_duracion_min minutos. Valida que:
--   1. el médico exista y esté activo,
--   2. la cita quede completa dentro de una franja de su horario,
--   3. no se cruce con otra cita PROGRAMADA o ATENDIDA del médico.
-- p_excluir_cita permite ignorar una cita concreta (por ejemplo, al reprogramarla).
-- Justificación: es la regla central del negocio; la usan el procedimiento
-- sp_agendar_cita y el endpoint de disponibilidad de la API.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_medico_disponible(
    p_id_medico     INT,
    p_fecha_hora    TIMESTAMP,
    p_duracion_min  INT DEFAULT 30,
    p_excluir_cita  INT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_fin TIMESTAMP := p_fecha_hora + make_interval(mins => p_duracion_min);
BEGIN
    -- 1. médico existente y activo
    IF NOT EXISTS (SELECT 1 FROM medico WHERE id_medico = p_id_medico AND activo) THEN
        RETURN FALSE;
    END IF;

    -- la cita no puede pasar a otro día
    IF v_fin::DATE <> p_fecha_hora::DATE THEN
        RETURN FALSE;
    END IF;

    -- 2. dentro de una franja de horario del médico
    IF NOT EXISTS (
        SELECT 1
        FROM horario_medico h
        WHERE h.id_medico  = p_id_medico
          AND h.dia_semana = EXTRACT(ISODOW FROM p_fecha_hora)
          AND p_fecha_hora::TIME >= h.hora_inicio
          AND v_fin::TIME        <= h.hora_fin
    ) THEN
        RETURN FALSE;
    END IF;

    -- 3. sin cruce con otras citas activas (solapamiento de intervalos)
    IF EXISTS (
        SELECT 1
        FROM cita c
        WHERE c.id_medico = p_id_medico
          AND c.estado IN ('PROGRAMADA', 'ATENDIDA')
          AND (p_excluir_cita IS NULL OR c.id_cita <> p_excluir_cita)
          AND c.fecha_hora < v_fin
          AND c.fecha_hora + make_interval(mins => c.duracion_min) > p_fecha_hora
    ) THEN
        RETURN FALSE;
    END IF;

    RETURN TRUE;
END;
$$;

-- ---------------------------------------------------------------------
-- fn_total_facturado
-- Suma lo facturado (pagos recibidos) por un médico entre dos fechas.
-- Justificación: reporte financiero que se reutiliza en la API y en consultas ad hoc.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_total_facturado(
    p_id_medico INT,
    p_desde     DATE,
    p_hasta     DATE
)
RETURNS NUMERIC(14,2)
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(SUM(p.valor), 0)::NUMERIC(14,2)
    FROM pago p
    JOIN cita c ON c.id_cita = p.id_cita
    WHERE c.id_medico = p_id_medico
      AND p.fecha_pago::DATE BETWEEN p_desde AND p_hasta;
$$;
