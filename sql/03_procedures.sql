-- =====================================================================
-- Trazamed - 03_procedures.sql : procedimientos almacenados
--
-- Manejo de transacciones:
--   * Cada CALL se ejecuta como una unidad atómica. La API abre la transacción,
--     llama al procedimiento y hace COMMIT si todo sale bien o ROLLBACK si
--     ocurre cualquier error. Desde psql, un CALL fuera de BEGIN ... COMMIT
--     corre en su propia transacción implícita.
--   * Dentro de los procedimientos, el bloque BEGIN ... EXCEPTION funciona
--     como un SAVEPOINT: si algo falla, PostgreSQL deshace todo lo hecho en el
--     bloque y luego se relanza el error con un mensaje claro.
--   * SELECT ... FOR UPDATE bloquea las filas involucradas para evitar
--     condiciones de carrera (dos usuarios agendando el mismo turno a la vez).
-- =====================================================================

-- ---------------------------------------------------------------------
-- sp_agendar_cita
-- Agenda una cita validando que el paciente exista, que el médico esté
-- disponible (fn_medico_disponible) y que el paciente no tenga otra cita
-- cruzada. Devuelve el id de la cita creada en p_id_cita.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_agendar_cita(
    p_id_paciente   INT,
    p_id_medico     INT,
    p_fecha_hora    TIMESTAMP,
    p_motivo        VARCHAR,
    p_duracion_min  INT DEFAULT 30,
    INOUT p_id_cita INT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_fin TIMESTAMP := p_fecha_hora + make_interval(mins => p_duracion_min);
BEGIN
    IF NOT EXISTS (SELECT 1 FROM paciente WHERE id_paciente = p_id_paciente) THEN
        RAISE EXCEPTION 'El paciente % no existe', p_id_paciente USING ERRCODE = 'P0002';
    END IF;

    -- Bloquea al médico: dos peticiones simultáneas para el mismo médico
    -- se atienden en orden y la segunda ya ve la cita de la primera.
    PERFORM 1 FROM medico WHERE id_medico = p_id_medico FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El médico % no existe', p_id_medico USING ERRCODE = 'P0002';
    END IF;

    IF NOT fn_medico_disponible(p_id_medico, p_fecha_hora, p_duracion_min) THEN
        RAISE EXCEPTION 'El médico % no está disponible el % (fuera de su horario, inactivo o con otra cita)',
            p_id_medico, to_char(p_fecha_hora, 'YYYY-MM-DD HH24:MI')
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM cita c
        WHERE c.id_paciente = p_id_paciente
          AND c.estado = 'PROGRAMADA'
          AND c.fecha_hora < v_fin
          AND c.fecha_hora + make_interval(mins => c.duracion_min) > p_fecha_hora
    ) THEN
        RAISE EXCEPTION 'El paciente % ya tiene otra cita programada en ese horario', p_id_paciente
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO cita (id_paciente, id_medico, fecha_hora, duracion_min, motivo)
    VALUES (p_id_paciente, p_id_medico, p_fecha_hora, p_duracion_min, p_motivo)
    RETURNING id_cita INTO p_id_cita;
END;
$$;

-- ---------------------------------------------------------------------
-- sp_atender_cita
-- Registra la atención de una cita en UNA sola transacción:
--   1. crea la consulta (diagnóstico),
--   2. registra la fórmula médica (el trigger trg_descontar_stock descuenta
--      el inventario y falla si no hay existencias),
--   3. genera el pago: valor de la especialidad + medicamentos recetados,
--   4. cambia el estado de la cita a ATENDIDA.
-- Si cualquier paso falla (por ejemplo, stock insuficiente), se deshace TODO.
-- p_medicamentos es un arreglo JSON:
--   [{"id_medicamento": 1, "cantidad": 10, "indicaciones": "..."}]
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_atender_cita(
    p_id_cita        INT,
    p_diagnostico    TEXT,
    p_observaciones  TEXT,
    p_medicamentos   JSONB,
    p_metodo_pago    VARCHAR,
    INOUT p_id_consulta INT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_estado  VARCHAR(12);
    v_fecha   TIMESTAMP;
    v_valor   NUMERIC(12,2);
    v_meds    NUMERIC(12,2);
    v_item    JSONB;
BEGIN
    -- Bloquea la cita para que nadie la cancele o atienda en paralelo.
    SELECT c.estado, c.fecha_hora, e.valor_consulta
      INTO v_estado, v_fecha, v_valor
    FROM cita c
    JOIN medico m       ON m.id_medico = c.id_medico
    JOIN especialidad e ON e.id_especialidad = m.id_especialidad
    WHERE c.id_cita = p_id_cita
    FOR UPDATE OF c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cita % no existe', p_id_cita USING ERRCODE = 'P0002';
    END IF;

    IF v_estado <> 'PROGRAMADA' THEN
        RAISE EXCEPTION 'La cita % no se puede atender porque su estado es %', p_id_cita, v_estado
            USING ERRCODE = 'P0001';
    END IF;

    -- No se atiende una cita de un día que aún no llega.
    IF v_fecha::DATE > CURRENT_DATE THEN
        RAISE EXCEPTION 'La cita % es el %: no se puede atender antes de su fecha',
            p_id_cita, to_char(v_fecha, 'YYYY-MM-DD HH24:MI')
            USING ERRCODE = 'P0001';
    END IF;

    BEGIN  -- inicio del bloque transaccional (SAVEPOINT implícito)
        INSERT INTO consulta (id_cita, diagnostico, observaciones)
        VALUES (p_id_cita, p_diagnostico, p_observaciones)
        RETURNING id_consulta INTO p_id_consulta;

        FOR v_item IN
            SELECT value FROM jsonb_array_elements(COALESCE(p_medicamentos, '[]'::JSONB))
        LOOP
            INSERT INTO formula_detalle (id_consulta, id_medicamento, cantidad, indicaciones)
            VALUES (
                p_id_consulta,
                (v_item ->> 'id_medicamento')::INT,
                (v_item ->> 'cantidad')::INT,
                v_item ->> 'indicaciones'
            );
        END LOOP;

        -- Se cobra la consulta más los medicamentos recetados (cantidad x precio).
        SELECT COALESCE(SUM(fd.cantidad * md.precio_unitario), 0)
          INTO v_meds
        FROM formula_detalle fd
        JOIN medicamento md ON md.id_medicamento = fd.id_medicamento
        WHERE fd.id_consulta = p_id_consulta;

        INSERT INTO pago (id_cita, valor, valor_medicamentos, metodo)
        VALUES (p_id_cita, v_valor + v_meds, v_meds, p_metodo_pago);

        UPDATE cita SET estado = 'ATENDIDA' WHERE id_cita = p_id_cita;
    EXCEPTION
        WHEN OTHERS THEN
            -- En este punto PostgreSQL ya revirtió la consulta, la fórmula,
            -- el descuento de stock y el pago (ROLLBACK TO SAVEPOINT).
            RAISE EXCEPTION 'No se pudo atender la cita %: %', p_id_cita, SQLERRM
                USING ERRCODE = SQLSTATE;
    END;
END;
$$;

-- ---------------------------------------------------------------------
-- sp_cambiar_estado_cita
-- Cierra una cita programada como CANCELADA o NO_ASISTIO.
-- Reglas: solo se cambian citas PROGRAMADAS y solo se marca inasistencia
-- cuando la hora de la cita ya pasó.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_cambiar_estado_cita(
    p_id_cita      INT,
    p_nuevo_estado VARCHAR
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_estado VARCHAR(12);
    v_fecha  TIMESTAMP;
BEGIN
    IF p_nuevo_estado NOT IN ('CANCELADA', 'NO_ASISTIO') THEN
        RAISE EXCEPTION 'Estado % no permitido: use CANCELADA o NO_ASISTIO', p_nuevo_estado
            USING ERRCODE = 'P0001';
    END IF;

    SELECT estado, fecha_hora INTO v_estado, v_fecha
    FROM cita WHERE id_cita = p_id_cita
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cita % no existe', p_id_cita USING ERRCODE = 'P0002';
    END IF;

    IF v_estado <> 'PROGRAMADA' THEN
        RAISE EXCEPTION 'Solo se pueden modificar citas PROGRAMADAS (la cita % está %)', p_id_cita, v_estado
            USING ERRCODE = 'P0001';
    END IF;

    IF p_nuevo_estado = 'NO_ASISTIO' AND v_fecha > now() THEN
        RAISE EXCEPTION 'No se puede marcar inasistencia de una cita que aún no ha ocurrido'
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE cita SET estado = p_nuevo_estado WHERE id_cita = p_id_cita;
END;
$$;

-- ---------------------------------------------------------------------
-- sp_registrar_medico
-- Da de alta un médico y su horario estándar (lunes a viernes, 08-12 y 14-18)
-- en UNA sola transacción: si algo falla (documento duplicado, especialidad
-- inexistente...) no queda ni el médico ni medio horario.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_registrar_medico(
    p_documento        VARCHAR,
    p_nombres          VARCHAR,
    p_apellidos        VARCHAR,
    p_registro_medico  VARCHAR,
    p_email            VARCHAR,
    p_telefono         VARCHAR,
    p_id_especialidad  INT,
    INOUT p_id_medico  INT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO medico (documento, nombres, apellidos, registro_medico, email, telefono, id_especialidad)
    VALUES (p_documento, p_nombres, p_apellidos, p_registro_medico, p_email, p_telefono, p_id_especialidad)
    RETURNING id_medico INTO p_id_medico;

    INSERT INTO horario_medico (id_medico, dia_semana, hora_inicio, hora_fin)
    SELECT p_id_medico, d.dia, t.ini, t.fin
    FROM generate_series(1, 5) AS d(dia)
    CROSS JOIN (VALUES (TIME '08:00', TIME '12:00'), (TIME '14:00', TIME '18:00')) AS t(ini, fin);
END;
$$;
