# Trazamed: trazabilidad clínica integral

[English](README.md) · **Español**

> Antes llamado SIGEC. Por compatibilidad conservan ese nombre técnico el repositorio, los contenedores (`sigec_api`, `sigec_db`) y la base de datos `sigec`.

Proyecto final de **Bases de Datos** (Universidad del Norte, curso 2424).

> Lea primero [CONTEXTO.md](CONTEXTO.md): requisitos cubiertos, cómo ejecutarlo y pendientes.

Trazamed gestiona pacientes, médicos, horarios, citas, consultas, fórmulas médicas,
inventario de medicamentos y pagos de una clínica. Las reglas de negocio viven
en **PostgreSQL** (funciones, procedimientos almacenados, vistas y triggers) y
se exponen con una **API REST en FastAPI**. Todo corre en contenedores
orquestados con **docker-compose**.

## Problema

Muchas clínicas pequeñas agendan por teléfono o en hojas de cálculo. Eso causa:

- citas cruzadas (un médico con dos pacientes a la misma hora),
- citas fuera del horario del médico o en fechas pasadas,
- inventario de farmacia desactualizado frente a lo recetado,
- poca trazabilidad sobre quién canceló o cambió una cita,
- ninguna información sobre inasistencias ni facturación por médico.

Trazamed resuelve esto llevando las reglas al motor de base de datos, de modo que se
cumplan sin importar quién escriba en las tablas.

## Arquitectura

```mermaid
flowchart LR
    C["Cliente<br/>(navegador, Swagger, Postman)"] -- "HTTP :8000" --> API
    subgraph Docker["docker-compose · red sigec_net"]
        API["Contenedor APP<br/>sigec_api<br/>FastAPI + psycopg"] -- "host: db : 5432" --> DB
        DB[("Contenedor BD<br/>sigec_db<br/>PostgreSQL 16<br/>tablas, fn, sp, vw, trg")]
        DB --- V[("Volumen pgdata")]
    end
    S["./sql/*.sql"] -. "docker-entrypoint-initdb.d" .-> DB
```

- El cliente **solo habla con la API**. La BD no publica puertos al exterior.
- La API se conecta a la BD usando el nombre del servicio `db` como host.
- Los scripts de `sql/` se ejecutan solos la primera vez que se crea el volumen.
- El volumen `pgdata` conserva los datos al reiniciar o recrear los contenedores.

![Arquitectura](docs/arquitectura.png)

## Requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (incluye `docker compose`), **o**
- Docker instalado dentro de WSL (Ubuntu). En ese caso basta con hacer doble clic en
  **`INICIAR_SIGEC.bat`** (detener con `DETENER_SIGEC.bat`). Mantenga abierta la ventana
  de logs durante la demo, porque así WSL no se apaga.

## Cómo levantar el proyecto

```bash
docker compose up -d --build
```

Luego abra:

- **Página de inicio (landing):** <http://localhost:8000> · **Acceso y registro:** <http://localhost:8000/login> · **Panel:** <http://localhost:8000/app>
- Documentación interactiva de la API (Swagger): <http://localhost:8000/docs>
- Estado del sistema: <http://localhost:8000/health>

### Acceso de usuarios

La landing es pública. El panel y la API exigen sesión: `/login` permite **ingresar** o **crear cuenta**
(contraseñas con PBKDF2-SHA256, cookie `HttpOnly` firmada, límite de intentos). El nombre del usuario queda en
la auditoría de cada cita (`auditoria_cita.usuario_app`). En producción defina `SECRET_KEY`.

**Roles y permisos (RBAC).** La matriz está en `app/src/permisos.py`; el servidor niega por defecto lo que no
está permitido y revisa el rol en la base de datos en cada petición (un cambio de rol o una cuenta desactivada
surten efecto de inmediato). Los datos sensibles se separan por rol: la historia clínica solo la leen el médico
tratante y el propio paciente, y Farmacia recibe únicamente medicamento, cantidad e indicación.

| Rol | Cuenta demo | Contraseña | Qué puede hacer |
|---|---|---|---|
| Administrador | `demo` | `Demo2026!` | Todo: usuarios, roles, matriz de permisos, auditoría de accesos |
| Recepción | `recepcion` | `Recepcion2026!` | Agenda y datos del paciente; sin historia clínica ni inventario |
| Médico | `medico` | `Medico2026!` | Sus citas y pacientes, atender y formular, historia de sus consultas |
| Farmacia | `farmacia` | `Farmacia2026!` | Inventario y fórmulas por dispensar (sin diagnóstico ni datos clínicos) |
| Paciente | `paciente` | `Paciente2026!` | Su portal: agendar, cancelar y ver su propia historia |

Quien se registra en `/login` queda como **Paciente** (se vincula por documento y fecha de nacimiento). El personal
lo crea un administrador en la vista **Usuarios**. La auditoría de accesos (`auditoria_acceso`) registra inicios de
sesión, intentos fallidos, accesos denegados, lecturas de historia clínica y cambios de rol. La tabla `usuario` y
`auditoria_acceso` se crean solas (`sql/07_usuarios.sql`).

**Sesión y bloqueo de cuentas.** La sesión se cierra tras **15 minutos sin actividad** (el navegador avisa un
minuto antes y permite seguir conectado; el servidor lo vuelve a comprobar en cada petición). Tras **5 contraseñas
incorrectas seguidas** la cuenta queda **bloqueada 15 minutos**; un administrador puede desbloquearla en la vista
Usuarios. Las cuentas demo no se bloquean (su clave es pública). Las contraseñas nuevas exigen mínimo 10 caracteres
con mayúscula, minúscula y número, sin el nombre de usuario ni claves comunes. Todo queda en `auditoria_acceso`
(`LOGIN_FALLIDO`, `CUENTA_BLOQUEADA`, `DESBLOQUEO`, `LOGOUT_INACTIVIDAD`). Se ajusta con las variables
`SESION_INACTIVIDAD_MIN`, `MAX_INTENTOS_FALLIDOS` y `BLOQUEO_MINUTOS` (ver `.env.example`).

### Interfaz web

La interfaz (HTML, CSS y JavaScript sin dependencias, en `app/src/static/`) la sirve el
mismo contenedor de la API y consume sus endpoints. Tiene estas secciones:

| Sección | Qué permite | Lógica de BD que usa |
|---|---|---|
| Inicio | Indicadores, próximas citas, facturación por médico, alertas de stock | `vw_resumen_medico`, `vw_agenda_detallada`, `vw_inventario_medicamentos` |
| Agenda de citas | Filtrar, agendar con turnos libres, atender con fórmula, cancelar, marcar inasistencia, ver detalle y auditoría | `fn_medico_disponible`, `sp_agendar_cita`, `sp_atender_cita`, `sp_cambiar_estado_cita`, triggers |
| Pacientes | CRUD, búsqueda e historial de citas | `fn_edad_paciente`, `vw_agenda_detallada` |
| Médicos | Tarjetas con indicadores, CRUD, horario, agenda y facturación por rango | `fn_total_facturado`, `vw_resumen_medico` |
| Farmacia | Inventario, alerta de stock bajo y reabastecimiento | `vw_inventario_medicamentos`, `trg_descontar_stock` |
| Reportes | Facturación diaria, desempeño por médico, auditoría y exportación CSV | `vw_resumen_medico`, `trg_auditoria_cita` |
| Laboratorio BD | Escenarios en vivo: doble reserva, rollback, cita en el pasado, funciones, auditoría | `sp_*`, `fn_*`, `trg_*` |

Extras de la interfaz: tema claro/oscuro, paleta de comandos `Ctrl+K`, calendario semanal, gráficos SVG y un panel **Actividad de la BD** (tecla `` ` ``) que muestra qué función, procedimiento, vista o trigger ejecutó cada acción.
| Especialidades | CRUD y valor de la consulta | — |

Otros comandos útiles:

```bash
docker compose logs -f api      # ver logs de la API
docker compose ps               # estado de los contenedores
docker compose down             # detener (conserva los datos)
docker compose down -v          # detener y BORRAR datos (vuelve a correr los scripts SQL)
docker compose exec db psql -U sigec -d sigec   # consola SQL dentro del contenedor
```

> Los scripts de `sql/` solo se ejecutan cuando el volumen está vacío. Si modifica
> un script, use `docker compose down -v` y vuelva a levantar el proyecto.

## Despliegue en la nube (Railway)

`Dockerfile` y `railway.json` en la raíz permiten desplegar la API en Railway con su PostgreSQL gestionado;
la API crea el esquema y los datos la primera vez. Guía paso a paso: [docs/RAILWAY.md](docs/RAILWAY.md).

## Estructura del repositorio

```
sigec/
├── docker-compose.yml
├── .env.example            # variables opcionales (credenciales, puerto)
├── README.md
├── app/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── src/
│       ├── main.py         # app FastAPI, manejo de errores de la BD
│       ├── db.py           # pool de conexiones (host = db)
│       ├── crud.py         # generador de endpoints CRUD
│       ├── routers.py      # endpoints que usan fn, sp, vw y triggers
│       └── schemas.py      # validación de datos de entrada
├── sql/
│   ├── 01_schema.sql       # 10 tablas, relaciones y restricciones
│   ├── 02_functions.sql    # 3 funciones
│   ├── 03_procedures.sql   # 3 procedimientos con transacciones
│   ├── 04_views.sql        # 3 vistas
│   ├── 05_triggers.sql     # 3 triggers
│   └── 06_seed.sql         # datos de prueba
├── scripts/levantar_wsl.sh # arranque con el Docker de WSL
├── INICIAR_SIGEC.bat / DETENER_SIGEC.bat
└── docs/
    ├── diagrama_er.png / .md       # diagrama ER (imagen y Mermaid)
    ├── arquitectura.png
    ├── Trazamed_Documento_Entregable.docx  # documento entregable (≤ 5 páginas)
    ├── guion_demo.md               # pasos de la demo en vivo
    ├── api_estructura.png          # diagrama de la estructura de la API
    └── generar_diagramas.py        # regenera diagrama_er.png y arquitectura.png
```

## Lógica programada en la base de datos

| Tipo | Nombre | Propósito |
|---|---|---|
| Función | `fn_edad_paciente` | Edad actual del paciente (no se guarda un dato derivado) |
| Función | `fn_medico_disponible` | Valida horario, estado activo y cruces de citas |
| Función | `fn_total_facturado` | Total facturado por un médico en un rango de fechas |
| Procedimiento | `sp_agendar_cita` | Agenda con validaciones y bloqueo `FOR UPDATE` contra la concurrencia |
| Procedimiento | `sp_atender_cita` | Consulta, fórmula, pago (consulta + medicamentos) y estado en **una transacción**; no atiende citas de días futuros |
| Procedimiento | `sp_registrar_medico` | Alta de médico + horario L–V en una transacción |
| Procedimiento | `sp_cambiar_estado_cita` | Cancelar o marcar inasistencia con reglas de estado |
| Vista | `vw_agenda_detallada` | Cita + paciente + médico + especialidad + pago |
| Vista | `vw_resumen_medico` | Citas por estado, % de inasistencia y facturación por médico |
| Vista | `vw_inventario_medicamentos` | Stock, unidades recetadas y alerta de stock bajo |
| Trigger | `trg_auditoria_cita` | Auditoría de creación y cambios de estado o fecha, con operador de la app (`usuario_app`) y usuario de BD |
| Trigger | `trg_validar_cita` | Impide citas en el pasado y cambios sobre citas cerradas |
| Trigger | `trg_descontar_stock` | Descuenta el inventario al recetar y bloquea si no alcanza |

## Endpoints principales

| Método | Ruta | Usa |
|---|---|---|
| GET/POST/PUT/PATCH/DELETE | `/especialidades`, `/medicos`, `/pacientes`, `/medicamentos`, `/horarios` | CRUD |
| GET | `/pacientes/{id}/edad` | `fn_edad_paciente` |
| GET | `/pacientes/{id}/historial` | `vw_agenda_detallada` |
| GET | `/medicos/{id}/disponibilidad?fecha_hora=` | `fn_medico_disponible` |
| GET | `/medicos/{id}/turnos-libres?fecha=` | `fn_medico_disponible` |
| GET | `/medicos/{id}/facturado?desde=&hasta=` | `fn_total_facturado` |
| GET | `/medicos/{id}/agenda` | `vw_agenda_detallada` |
| GET | `/citas` (filtros: estado, médico, paciente, fechas) | `vw_agenda_detallada` |
| POST | `/citas` | `sp_agendar_cita` + `trg_validar_cita` + `trg_auditoria_cita` |
| POST | `/medicos/con-horario` | `sp_registrar_medico` |
| POST | `/citas/{id}/atender` | `sp_atender_cita` + `trg_descontar_stock` |
| POST | `/citas/{id}/cancelar`, `/citas/{id}/inasistencia` | `sp_cambiar_estado_cita` |
| GET | `/citas/{id}/consulta` | consulta + fórmula |
| GET | `/citas/{id}/auditoria`, `/reportes/auditoria` | tabla llenada por `trg_auditoria_cita` |
| GET | `/reportes/medicos` | `vw_resumen_medico` |
| GET | `/reportes/inventario?solo_bajo=true` | `vw_inventario_medicamentos` |

Los errores de negocio que lanzan los procedimientos y triggers (`RAISE EXCEPTION`)
llegan al cliente como JSON con un código HTTP adecuado (400, 404 o 409).

## Datos de prueba

`06_seed.sql` carga 6 especialidades, 8 médicos con horarios, 20 pacientes,
10 medicamentos y 29 citas: 4 programadas para hoy (para atender en la demo), el historial de las dos semanas anteriores
(atendidas, canceladas e inasistencias, con consultas, fórmulas y pagos) y la
agenda de la semana siguiente. Las fechas se calculan a partir del día actual,
así la demo funciona cualquier día.

## Equipo

| Integrante | Rol en la sustentación |
|---|---|
| Andrés Parejo | Problema y alcance |
| Valeria Flórez | Modelo de datos |
| Sara Ibañez | Arquitectura y contenedores |
| Víctor Mendoza | Funciones y procedimientos |
| Santiago Molina | Vistas y triggers |
| Todo el equipo (conduce Valeria Flórez) | Demo en vivo y conclusiones |
