-- =====================================================================
-- Trazamed - 07_usuarios.sql : cuentas, roles y registro de accesos
-- Tablas de soporte (no forman parte del modelo clínico de 10 tablas).
-- Es idempotente: la API la ejecuta en cada arranque, así también se
-- crea en bases ya existentes. La contraseña nunca se guarda en claro:
-- solo el hash PBKDF2-SHA256 con sal (lo calcula la API).
-- Roles: ADMIN, RECEPCION, MEDICO, FARMACIA y PACIENTE. Las cuentas de
-- demostración de cada rol las crea la API al arrancar.
-- =====================================================================
CREATE TABLE IF NOT EXISTS usuario (
    id_usuario     SERIAL       PRIMARY KEY,
    usuario        VARCHAR(30)  NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9_.]{3,30}$'),
    nombre         VARCHAR(80)  NOT NULL,
    email          VARCHAR(120) NOT NULL UNIQUE,
    clave_hash     TEXT         NOT NULL,
    rol            VARCHAR(10)  NOT NULL DEFAULT 'PACIENTE'
        CONSTRAINT usuario_rol_check CHECK (rol IN ('ADMIN', 'RECEPCION', 'MEDICO', 'FARMACIA', 'PACIENTE')),
    es_demo        BOOLEAN      NOT NULL DEFAULT FALSE,
    fecha_registro TIMESTAMP    NOT NULL DEFAULT now(),
    ultimo_ingreso TIMESTAMP,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    id_medico      INT          REFERENCES medico (id_medico)     ON DELETE SET NULL,  -- rol MEDICO
    id_paciente    INT          REFERENCES paciente (id_paciente) ON DELETE SET NULL   -- rol PACIENTE
);

-- Quién entró, quién fue rechazado y quién leyó una historia clínica.
CREATE TABLE IF NOT EXISTS auditoria_acceso (
    id_evento  SERIAL       PRIMARY KEY,
    fecha      TIMESTAMP    NOT NULL DEFAULT now(),
    usuario    VARCHAR(80),
    rol        VARCHAR(10),
    accion     VARCHAR(40)  NOT NULL,   -- LOGIN, LOGIN_FALLIDO, ACCESO_DENEGADO, LECTURA_HISTORIA, CAMBIO_ROL...
    detalle    VARCHAR(300),
    ip         VARCHAR(60)
);
CREATE INDEX IF NOT EXISTS ix_auditoria_acceso_fecha ON auditoria_acceso (fecha DESC);
