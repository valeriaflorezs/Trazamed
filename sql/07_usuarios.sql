-- =====================================================================
-- Trazamed - 07_usuarios.sql : cuentas de acceso a la aplicación
-- Tabla de soporte (no forma parte del modelo clínico de 10 tablas).
-- Es idempotente: la API la ejecuta en cada arranque, así también se
-- crea en bases ya existentes. La contraseña nunca se guarda en claro:
-- solo el hash PBKDF2-SHA256 con sal (lo calcula la API).
-- El usuario ficticio "demo" lo crea la API al arrancar.
-- =====================================================================
CREATE TABLE IF NOT EXISTS usuario (
    id_usuario     SERIAL       PRIMARY KEY,
    usuario        VARCHAR(30)  NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9_.]{3,30}$'),
    nombre         VARCHAR(80)  NOT NULL,
    email          VARCHAR(120) NOT NULL UNIQUE,
    clave_hash     TEXT         NOT NULL,
    rol            VARCHAR(10)  NOT NULL DEFAULT 'OPERADOR' CHECK (rol IN ('ADMIN', 'OPERADOR')),
    es_demo        BOOLEAN      NOT NULL DEFAULT FALSE,
    fecha_registro TIMESTAMP    NOT NULL DEFAULT now(),
    ultimo_ingreso TIMESTAMP
);
