# Trazamed: Sistema Integral de Gestión de Citas
**Proyecto final, Bases de Datos (curso 2424), Universidad del Norte**
Integrantes: Andrés Parejo, Valeria Flórez, Sara Ibañez, Víctor Mendoza y Santiago Molina

---

## 1. Descripción del problema

Las clínicas pequeñas y medianas suelen asignar citas por teléfono o en hojas de
cálculo compartidas. Eso causa cruces de horario (dos pacientes con el mismo médico a
la misma hora), citas fuera del horario de atención, inventario de farmacia que no
coincide con lo recetado y ninguna trazabilidad sobre cancelaciones o cambios.
Además, la gerencia no sabe cuántos pacientes faltan a sus citas ni cuánto factura
cada médico.

**Trazamed** centraliza pacientes, médicos, horarios, citas, consultas, fórmulas,
inventario y pagos. Las reglas críticas se implementan **dentro del motor de base
de datos**, así se cumplen siempre, sin importar qué aplicación escriba en las tablas.

**Alcance:** agendamiento validado, atención de citas (diagnóstico, fórmula y pago),
cancelación e inasistencia, control de inventario, auditoría y reportes gerenciales.
La aplicación tiene acceso con usuario y contraseña (registro, sesión y cinco roles con permisos por rol: administrador, recepción, médico, farmacia y paciente); queda fuera la historia clínica completa.

## 2. Modelo entidad-relación

Son 10 tablas del modelo clínico: 9 del negocio y 1 de auditoría (`docs/diagrama_er.png`). Aparte existe la tabla de soporte `usuario` (cuentas de acceso a la aplicación), fuera del diagrama.

![Diagrama ER](diagrama_er.png)

**Normalización (3FN):**
- **1FN:** todos los atributos son atómicos. Los medicamentos de una fórmula van en
  `formula_detalle` y no en una lista dentro de `consulta`.
- **2FN:** la única llave compuesta, `formula_detalle (id_consulta, id_medicamento)`,
  solo tiene atributos que dependen de la llave completa (`cantidad`, `indicaciones`).
- **3FN:** no hay dependencias transitivas. El valor de la consulta depende de la
  especialidad, así que está en `especialidad` y no en `medico` ni en `cita`. El nombre
  de la especialidad no se repite en `medico`. La edad se calcula con una función y no
  se almacena.

## 3. Diccionario de datos

| Tabla | Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|---|
| especialidad | id_especialidad | SERIAL | PK | Identificador |
| | nombre | VARCHAR(80) | NOT NULL, UNIQUE | Nombre de la especialidad |
| | descripcion | TEXT | | Descripción |
| | valor_consulta | NUMERIC(12,2) | NOT NULL, ≥ 0 | Precio de la consulta |
| medico | id_medico | SERIAL | PK | Identificador |
| | documento | VARCHAR(20) | NOT NULL, UNIQUE | Cédula |
| | nombres, apellidos | VARCHAR(80) | NOT NULL | Nombre completo |
| | registro_medico | VARCHAR(30) | NOT NULL, UNIQUE | Registro profesional |
| | email | VARCHAR(120) | NOT NULL, UNIQUE | Correo |
| | telefono | VARCHAR(20) | | Teléfono |
| | id_especialidad | INT | FK → especialidad | Especialidad del médico |
| | activo | BOOLEAN | DEFAULT TRUE | Si atiende actualmente |
| paciente | id_paciente | SERIAL | PK | Identificador |
| | tipo_documento | VARCHAR(3) | CC/TI/CE/PA/RC; UNIQUE con documento | Tipo de documento |
| | documento | VARCHAR(20) | NOT NULL | Número de documento |
| | nombres, apellidos | VARCHAR(80) | NOT NULL | Nombre completo |
| | fecha_nacimiento | DATE | NOT NULL, ≤ hoy | Fecha de nacimiento |
| | sexo | CHAR(1) | M/F/O | Sexo |
| | telefono, email, direccion | VARCHAR | | Contacto |
| | fecha_registro | TIMESTAMP | DEFAULT now() | Fecha de alta |
| horario_medico | id_horario | SERIAL | PK | Identificador |
| | id_medico | INT | FK → medico | Médico |
| | dia_semana | SMALLINT | 1 a 7 (ISO) | Día de la semana |
| | hora_inicio, hora_fin | TIME | fin > inicio | Franja de atención |
| cita | id_cita | SERIAL | PK | Identificador |
| | id_paciente | INT | FK → paciente | Paciente |
| | id_medico | INT | FK → medico | Médico |
| | fecha_hora | TIMESTAMP | NOT NULL; único por médico si no está cancelada | Inicio de la cita |
| | duracion_min | SMALLINT | 10 a 120, DEFAULT 30 | Duración |
| | motivo | VARCHAR(255) | | Motivo de consulta |
| | estado | VARCHAR(12) | PROGRAMADA/ATENDIDA/CANCELADA/NO_ASISTIO | Estado |
| | fecha_creacion | TIMESTAMP | DEFAULT now() | Fecha en que se agendó |
| consulta | id_consulta | SERIAL | PK | Identificador |
| | id_cita | INT | FK → cita, UNIQUE (1:1) | Cita atendida |
| | diagnostico | TEXT | NOT NULL | Diagnóstico |
| | observaciones | TEXT | | Notas |
| | fecha_atencion | TIMESTAMP | DEFAULT now() | Momento de la atención |
| medicamento | id_medicamento | SERIAL | PK | Identificador |
| | nombre | VARCHAR(120) | NOT NULL, UNIQUE | Nombre y concentración |
| | presentacion | VARCHAR(80) | | Tableta, crema, etc. |
| | stock, stock_minimo | INT | ≥ 0 | Existencias y umbral de alerta |
| | precio_unitario | NUMERIC(12,2) | ≥ 0 | Precio |
| formula_detalle | id_consulta | INT | PK, FK → consulta | Consulta |
| | id_medicamento | INT | PK, FK → medicamento | Medicamento recetado |
| | cantidad | INT | > 0 | Unidades |
| | indicaciones | VARCHAR(255) | | Posología |
| pago | id_pago | SERIAL | PK | Identificador |
| | id_cita | INT | FK → cita, UNIQUE | Cita pagada |
| | valor | NUMERIC(12,2) | ≥ 0 | Total cobrado (consulta + medicamentos) |
| | valor_medicamentos | NUMERIC(12,2) | ≥ 0, DEFAULT 0 | Parte del total que corresponde a lo recetado |
| | metodo | VARCHAR(15) | EFECTIVO/TARJETA/TRANSFERENCIA/EPS | Medio de pago |
| | fecha_pago | TIMESTAMP | DEFAULT now() | Fecha del pago |
| usuario (soporte) | id_usuario, usuario, nombre, email, clave_hash, rol, es_demo | SERIAL, VARCHAR… | PK, UNIQUE usuario y email, rol ADMIN, RECEPCION, MEDICO, FARMACIA o PACIENTE | Cuentas de la aplicación; la clave se guarda como hash PBKDF2-SHA256 con sal |
| auditoria_cita | id_auditoria | BIGSERIAL | PK | Identificador |
| | id_cita | INT | NOT NULL (sin FK, a propósito) | Cita afectada |
| | operacion | VARCHAR(10) | INSERT/UPDATE/DELETE | Tipo de cambio |
| | estado_anterior, estado_nuevo | VARCHAR(12) | | Cambio de estado |
| | fecha_anterior, fecha_nueva | TIMESTAMP | | Cambio de fecha |
| | usuario_bd | VARCHAR(63) | DEFAULT current_user | Usuario de BD |
| | usuario_app | VARCHAR(80) | NULL | Operador de la aplicación (lo envía la API con `set_config`) |
| | fecha_evento | TIMESTAMP | DEFAULT now() | Momento del cambio |

## 4. Arquitectura

![Arquitectura](arquitectura.png)

- **Contenedor APP (`sigec_api`)**: Python 3.12, FastAPI y psycopg 3 con un pool de
  conexiones. Es el único punto de entrada para el cliente.
- **Contenedor BD (`sigec_db`)**: PostgreSQL 16. No publica puertos al exterior. Los
  scripts `sql/01..06` se montan en `/docker-entrypoint-initdb.d` y crean el modelo, la
  lógica y los datos de prueba.
- **Red `sigec_net`**: la API resuelve el host `db` por el nombre del servicio.
- **Volumen `pgdata`**: los datos sobreviven a reinicios y recreaciones.
- **Healthcheck**: la API espera a que la BD esté lista (`depends_on: service_healthy`).

## 5. Justificación de la lógica programada

### Funciones
| Nombre | Justificación |
|---|---|
| `fn_edad_paciente(id)` | La edad cambia cada día. Guardarla crearía un dato derivado desactualizado y rompería la 3FN, así que se calcula a partir de la fecha de nacimiento. La usa la vista de agenda. |
| `fn_medico_disponible(id, fecha_hora, duración)` | Concentra la regla principal del negocio: el médico está activo, la cita cabe en una franja de su horario y no se solapa con otra cita. La usan `sp_agendar_cita` y los endpoints de disponibilidad y turnos libres, así que la regla se escribe una sola vez. |
| `fn_total_facturado(id, desde, hasta)` | Reporte financiero parametrizable que se reutiliza desde la API o desde SQL directo. |

### Procedimientos almacenados
| Nombre | Justificación y transacciones |
|---|---|
| `sp_agendar_cita` | Valida que el paciente exista, la disponibilidad del médico y que el paciente no tenga otra cita cruzada. Bloquea la fila del médico con `FOR UPDATE` para que dos agendamientos simultáneos no tomen el mismo turno. Devuelve el id creado (parámetro `INOUT`). |
| `sp_atender_cita` | Registra la consulta, la fórmula (cada línea dispara el descuento de stock), el pago (valor de la especialidad **más** cantidad × precio de lo recetado) y el cambio de estado como **una sola unidad atómica**; no permite atender citas de un día que aún no llega. El bloque `BEGIN … EXCEPTION` actúa como `SAVEPOINT`: si falla cualquier paso (por ejemplo, stock insuficiente), se revierte todo y el error se relanza. La API hace `COMMIT` solo si el `CALL` termina bien. |
| `sp_registrar_medico` | Alta de un médico y de sus 10 franjas de horario (L–V, 08–12 y 14–18) en **una sola transacción**: si falla el documento o la especialidad, no queda un médico sin horario. |
| `sp_cambiar_estado_cita` | Centraliza las transiciones de estado: solo las citas PROGRAMADAS pasan a CANCELADA o NO_ASISTIO, y la inasistencia solo se marca si la hora ya pasó. Bloquea la cita con `FOR UPDATE`. |

### Vistas
| Nombre | Justificación |
|---|---|
| `vw_agenda_detallada` | Une **5 tablas** (cita, paciente, médico, especialidad y pago). Es la consulta más frecuente (agenda, historial, detalle) y evita repetir los JOIN en la aplicación. |
| `vw_resumen_medico` | Tablero gerencial: citas por estado, porcentaje de inasistencia y total facturado por médico, con `COUNT … FILTER` y `LEFT JOIN`. |
| `vw_inventario_medicamentos` | Muestra el stock actual, las unidades recetadas y la alerta `BAJO` para reabastecer. |

### Triggers
| Nombre | Tipo | Justificación |
|---|---|---|
| `trg_auditoria_cita` | AFTER INSERT/UPDATE/DELETE | **Auditoría**: guarda cada creación, cambio de estado o de fecha, con el operador de la aplicación (`usuario_app`), el usuario de la BD y el momento. Funciona aunque el cambio no pase por la API (entonces `usuario_app` queda vacío y `usuario_bd` identifica quién escribió). |
| `trg_validar_cita` | BEFORE INSERT/UPDATE | **Validación**: impide citas en el pasado y cambios de estado sobre citas ya cerradas. |
| `trg_descontar_stock` | BEFORE INSERT en formula_detalle | **Actualización automática**: descuenta el inventario al recetar y aborta si no hay existencias, lo que hace que `sp_atender_cita` revierta toda la atención. |

## 6. API REST

FastAPI genera la documentación en `/docs`. Ofrece CRUD completo (GET, POST, PUT,
PATCH y DELETE) de especialidades, médicos, pacientes, medicamentos y horarios.
También tiene endpoints que invocan las funciones (`/disponibilidad`, `/turnos-libres`,
`/facturado`, `/edad`), los procedimientos (`POST /citas`, `/atender`, `/cancelar`,
`/inasistencia`) y las vistas (`/citas`, `/reportes/*`). Los errores de PostgreSQL
(`RAISE EXCEPTION`, `UNIQUE`, `FK`, `CHECK`) se traducen a respuestas JSON con códigos
HTTP 400, 404 o 409.

## 7. Conclusiones y lecciones aprendidas

- Poner las reglas críticas en la BD garantiza la integridad aunque existan varias
  aplicaciones o accesos directos.
- Las transacciones y los bloqueos (`FOR UPDATE`) son indispensables cuando varias
  personas agendan al mismo tiempo.
- Docker y docker-compose permiten que cualquier integrante levante el sistema completo
  con un solo comando y en un entorno idéntico.
- _Agregar las lecciones propias del equipo._
