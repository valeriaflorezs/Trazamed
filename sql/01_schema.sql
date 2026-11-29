-- =====================================================================
-- Trazamed - Sistema Integral de Gestión de Citas
-- 01_schema.sql : tablas, relaciones y restricciones (normalizado a 3FN)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Catálogo de especialidades médicas. El valor de la consulta depende
-- de la especialidad (no del médico), por eso vive aquí (3FN).
-- ---------------------------------------------------------------------
CREATE TABLE especialidad (
    id_especialidad  SERIAL        PRIMARY KEY,
    nombre           VARCHAR(80)   NOT NULL UNIQUE,
    descripcion      TEXT,
    valor_consulta   NUMERIC(12,2) NOT NULL CHECK (valor_consulta >= 0)
);

-- ---------------------------------------------------------------------
-- Médicos de la clínica. Cada médico pertenece a una especialidad.
-- ---------------------------------------------------------------------
CREATE TABLE medico (
    id_medico        SERIAL       PRIMARY KEY,
    documento        VARCHAR(20)  NOT NULL UNIQUE,
    nombres          VARCHAR(80)  NOT NULL,
    apellidos        VARCHAR(80)  NOT NULL,
    registro_medico  VARCHAR(30)  NOT NULL UNIQUE,
    email            VARCHAR(120) NOT NULL UNIQUE,
    telefono         VARCHAR(20),
    id_especialidad  INT          NOT NULL
        REFERENCES especialidad (id_especialidad)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    activo           BOOLEAN      NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------
-- Pacientes. Se identifican por tipo + número de documento.
-- ---------------------------------------------------------------------
CREATE TABLE paciente (
    id_paciente      SERIAL       PRIMARY KEY,
    tipo_documento   VARCHAR(3)   NOT NULL
        CHECK (tipo_documento IN ('CC', 'TI', 'CE', 'PA', 'RC')),
    documento        VARCHAR(20)  NOT NULL,
    nombres          VARCHAR(80)  NOT NULL,
    apellidos        VARCHAR(80)  NOT NULL,
    fecha_nacimiento DATE         NOT NULL CHECK (fecha_nacimiento <= CURRENT_DATE),
    sexo             CHAR(1)      CHECK (sexo IN ('M', 'F', 'O')),
    telefono         VARCHAR(20),
    email            VARCHAR(120),
    direccion        VARCHAR(200),
    fecha_registro   TIMESTAMP    NOT NULL DEFAULT now(),
    CONSTRAINT uq_paciente_documento UNIQUE (tipo_documento, documento)
);

-- ---------------------------------------------------------------------
-- Franjas de atención de cada médico (día ISO: 1 = lunes ... 7 = domingo).
-- ---------------------------------------------------------------------
CREATE TABLE horario_medico (
    id_horario   SERIAL   PRIMARY KEY,
    id_medico    INT      NOT NULL REFERENCES medico (id_medico) ON DELETE CASCADE,
    dia_semana   SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    hora_inicio  TIME     NOT NULL,
    hora_fin     TIME     NOT NULL,
    CONSTRAINT ck_horario_rango CHECK (hora_fin > hora_inicio),
    CONSTRAINT uq_horario UNIQUE (id_medico, dia_semana, hora_inicio)
);

-- ---------------------------------------------------------------------
-- Citas: relación entre paciente y médico en una fecha y hora.
-- ---------------------------------------------------------------------
CREATE TABLE cita (
    id_cita         SERIAL       PRIMARY KEY,
    id_paciente     INT          NOT NULL REFERENCES paciente (id_paciente) ON DELETE RESTRICT,
    id_medico       INT          NOT NULL REFERENCES medico (id_medico)     ON DELETE RESTRICT,
    fecha_hora      TIMESTAMP    NOT NULL,
    duracion_min    SMALLINT     NOT NULL DEFAULT 30 CHECK (duracion_min BETWEEN 10 AND 120),
    motivo          VARCHAR(255),
    estado          VARCHAR(12)  NOT NULL DEFAULT 'PROGRAMADA'
        CHECK (estado IN ('PROGRAMADA', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO')),
    fecha_creacion  TIMESTAMP    NOT NULL DEFAULT now()
);

-- Un médico no puede tener dos citas que ocupen el mismo turno. Solo cuentan las
-- PROGRAMADAS y ATENDIDAS (igual que fn_medico_disponible): una cita cancelada o
-- con inasistencia libera el turno.
CREATE UNIQUE INDEX ux_cita_medico_fecha
    ON cita (id_medico, fecha_hora) WHERE estado IN ('PROGRAMADA', 'ATENDIDA');
CREATE INDEX ix_cita_paciente ON cita (id_paciente);
CREATE INDEX ix_cita_fecha    ON cita (fecha_hora);

-- ---------------------------------------------------------------------
-- Consulta: resultado clínico de una cita atendida (relación 1:1).
-- ---------------------------------------------------------------------
CREATE TABLE consulta (
    id_consulta     SERIAL     PRIMARY KEY,
    id_cita         INT        NOT NULL UNIQUE REFERENCES cita (id_cita) ON DELETE RESTRICT,
    diagnostico     TEXT       NOT NULL,
    observaciones   TEXT,
    fecha_atencion  TIMESTAMP  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Inventario de medicamentos de la farmacia de la clínica.
-- ---------------------------------------------------------------------
CREATE TABLE medicamento (
    id_medicamento  SERIAL        PRIMARY KEY,
    nombre          VARCHAR(120)  NOT NULL UNIQUE,
    presentacion    VARCHAR(80),
    stock           INT           NOT NULL DEFAULT 0  CHECK (stock >= 0),
    stock_minimo    INT           NOT NULL DEFAULT 10 CHECK (stock_minimo >= 0),
    precio_unitario NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0)
);

-- ---------------------------------------------------------------------
-- Fórmula médica: medicamentos recetados en una consulta (N:M).
-- ---------------------------------------------------------------------
CREATE TABLE formula_detalle (
    id_consulta     INT          NOT NULL REFERENCES consulta (id_consulta)       ON DELETE CASCADE,
    id_medicamento  INT          NOT NULL REFERENCES medicamento (id_medicamento) ON DELETE RESTRICT,
    cantidad        INT          NOT NULL CHECK (cantidad > 0),
    indicaciones    VARCHAR(255),
    PRIMARY KEY (id_consulta, id_medicamento)
);

-- ---------------------------------------------------------------------
-- Pago de la cita (una cita atendida genera exactamente un pago).
-- valor = valor de la consulta + valor_medicamentos (cantidad x precio_unitario
-- de lo recetado), calculado por sp_atender_cita.
-- ---------------------------------------------------------------------
CREATE TABLE pago (
    id_pago     SERIAL        PRIMARY KEY,
    id_cita     INT           NOT NULL UNIQUE REFERENCES cita (id_cita) ON DELETE RESTRICT,
    valor       NUMERIC(12,2) NOT NULL CHECK (valor >= 0),
    valor_medicamentos NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (valor_medicamentos >= 0),
    metodo      VARCHAR(15)   NOT NULL
        CHECK (metodo IN ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'EPS')),
    fecha_pago  TIMESTAMP     NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Auditoría de citas. La llena automáticamente el trigger trg_auditoria_cita.
-- No tiene FK a cita a propósito: el historial debe conservarse siempre.
-- ---------------------------------------------------------------------
CREATE TABLE auditoria_cita (
    id_auditoria     BIGSERIAL    PRIMARY KEY,
    id_cita          INT          NOT NULL,
    operacion        VARCHAR(10)  NOT NULL,
    estado_anterior  VARCHAR(12),
    estado_nuevo     VARCHAR(12),
    fecha_anterior   TIMESTAMP,
    fecha_nueva      TIMESTAMP,
    usuario_bd       VARCHAR(63)  NOT NULL DEFAULT current_user,
    usuario_app      VARCHAR(80),   -- operador identificado por la API (sigec.usuario)
    fecha_evento     TIMESTAMP    NOT NULL DEFAULT now()
);
CREATE INDEX ix_auditoria_cita ON auditoria_cita (id_cita);
