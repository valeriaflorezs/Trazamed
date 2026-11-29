-- =====================================================================
-- Trazamed - 05_triggers.sql : triggers
-- =====================================================================

-- ---------------------------------------------------------------------
-- trg_auditoria_cita  (AUDITORÍA)
-- Registra en auditoria_cita cada cita creada y cada cambio de estado o de
-- fecha. Justificación: trazabilidad. Guarda el operador de la aplicación
-- (usuario_app, enviado por la API) y el usuario de la BD (usuario_bd), así se
-- sabe quién y cuándo canceló o reprogramó, incluso si escribieron por psql.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_trg_auditoria_cita()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    -- Operador que la API declara con set_config('sigec.usuario', ..., true);
    -- si la escritura viene de fuera de la API (psql), queda NULL.
    v_app VARCHAR(80) := NULLIF(current_setting('sigec.usuario', true), '');
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO auditoria_cita (id_cita, operacion, estado_nuevo, fecha_nueva, usuario_app)
        VALUES (NEW.id_cita, 'INSERT', NEW.estado, NEW.fecha_hora, v_app);

    ELSIF TG_OP = 'UPDATE'
          AND (NEW.estado IS DISTINCT FROM OLD.estado
               OR NEW.fecha_hora IS DISTINCT FROM OLD.fecha_hora) THEN
        INSERT INTO auditoria_cita (id_cita, operacion, estado_anterior, estado_nuevo,
                                    fecha_anterior, fecha_nueva, usuario_app)
        VALUES (NEW.id_cita, 'UPDATE', OLD.estado, NEW.estado, OLD.fecha_hora, NEW.fecha_hora, v_app);

    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO auditoria_cita (id_cita, operacion, estado_anterior, fecha_anterior, usuario_app)
        VALUES (OLD.id_cita, 'DELETE', OLD.estado, OLD.fecha_hora, v_app);
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auditoria_cita
AFTER INSERT OR UPDATE OR DELETE ON cita
FOR EACH ROW
EXECUTE FUNCTION fn_trg_auditoria_cita();

-- ---------------------------------------------------------------------
-- trg_validar_cita  (VALIDACIÓN)
--   * No permite crear o reprogramar citas en el pasado.
--   * Las citas en estado final (ATENDIDA, CANCELADA, NO_ASISTIO) no pueden
--     cambiar de estado.
-- Justificación: protege la integridad del negocio aunque se escriba en la
-- tabla directamente, sin pasar por los procedimientos.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_trg_validar_cita()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (TG_OP = 'INSERT' OR NEW.fecha_hora IS DISTINCT FROM OLD.fecha_hora)
       AND NEW.fecha_hora < now() THEN
        RAISE EXCEPTION 'No se pueden agendar citas en el pasado (%)',
            to_char(NEW.fecha_hora, 'YYYY-MM-DD HH24:MI')
            USING ERRCODE = 'P0001';
    END IF;

    IF TG_OP = 'UPDATE'
       AND OLD.estado IN ('ATENDIDA', 'CANCELADA', 'NO_ASISTIO')
       AND NEW.estado IS DISTINCT FROM OLD.estado THEN
        RAISE EXCEPTION 'La cita % ya está cerrada (%) y no puede cambiar de estado',
            OLD.id_cita, OLD.estado
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validar_cita
BEFORE INSERT OR UPDATE ON cita
FOR EACH ROW
EXECUTE FUNCTION fn_trg_validar_cita();

-- ---------------------------------------------------------------------
-- trg_descontar_stock  (ACTUALIZACIÓN AUTOMÁTICA + VALIDACIÓN)
-- Al recetar un medicamento se descuenta el inventario. Si no hay stock
-- suficiente, la operación falla (y sp_atender_cita revierte todo).
-- Justificación: el inventario siempre queda consistente con las fórmulas.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_trg_descontar_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_stock INT;
BEGIN
    UPDATE medicamento
       SET stock = stock - NEW.cantidad
     WHERE id_medicamento = NEW.id_medicamento
       AND stock >= NEW.cantidad;

    IF NOT FOUND THEN
        SELECT stock INTO v_stock FROM medicamento WHERE id_medicamento = NEW.id_medicamento;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'El medicamento % no existe', NEW.id_medicamento
                USING ERRCODE = 'P0002';
        END IF;
        RAISE EXCEPTION 'Stock insuficiente para el medicamento %: disponible %, solicitado %',
            NEW.id_medicamento, v_stock, NEW.cantidad
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_descontar_stock
BEFORE INSERT ON formula_detalle
FOR EACH ROW
EXECUTE FUNCTION fn_trg_descontar_stock();
