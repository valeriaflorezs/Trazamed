# Trazamed: end-to-end clinical traceability

**English** · [Español](README.es.md)

> Formerly called SIGEC. For compatibility, the containers (`sigec_api`, `sigec_db`) and the database (`sigec`) keep that technical name.

**Live app (Railway):** <https://trazamed.up.railway.app>

Trazamed manages patients, doctors, schedules, appointments, consultations, prescriptions, drug inventory and payments for a clinic. The business rules live **inside PostgreSQL** (functions, stored procedures, views and triggers) and are exposed through a **FastAPI REST API** with role-based access and a dependency-free web interface. Everything runs in containers orchestrated with **docker-compose**, and the same image deploys to Railway.

Final project for the Databases course at Universidad del Norte (Barranquilla, Colombia), built by a team of five.

## Problem

Many small clinics book appointments by phone or in spreadsheets. That leads to:

- double bookings (one doctor with two patients at the same time),
- appointments outside the doctor's hours or in the past,
- pharmacy stock out of sync with what is prescribed,
- no trace of who cancelled or changed an appointment,
- no data on no-shows or billing per doctor.

Trazamed moves those rules into the database engine, so they hold no matter who writes to the tables.

## Architecture

```mermaid
flowchart LR
    C["Client<br/>(browser, Swagger, Postman)"] -- "HTTP :8000" --> API
    subgraph Docker["docker-compose · network sigec_net"]
        API["App container<br/>sigec_api<br/>FastAPI + psycopg"] -- "host: db : 5432" --> DB
        DB[("DB container<br/>sigec_db<br/>PostgreSQL 16<br/>tables, fn, sp, vw, trg")]
        DB --- V[("pgdata volume")]
    end
    S["./sql/*.sql"] -. "docker-entrypoint-initdb.d" .-> DB
```

- The client **only talks to the API**; the database exposes no public ports.
- The API reaches the database through the `db` service name, using a connection pool.
- The `sql/` scripts run automatically the first time the volume is created; on Railway the API applies them on first start if the schema is missing.
- Database errors raised by procedures and triggers (`RAISE EXCEPTION`) reach the client as JSON with a proper HTTP status (400, 404 or 409).

![Architecture](docs/arquitectura.png)

## Tech stack

PostgreSQL 16 (PL/pgSQL) · Python · FastAPI · psycopg 3 + psycopg-pool · Uvicorn · HTML, CSS and vanilla JavaScript · Docker and docker-compose · Railway.

## What it delivers

| Requirement | Course minimum | Trazamed |
|---|---|---|
| Normalized model (3NF) | 6 tables | 10 domain tables (+ users and access audit) |
| Containers | App + DB | `sigec_api` + `sigec_db`, internal network and volume |
| REST API with CRUD | 1 API | FastAPI with CRUD and endpoints backed by database logic |
| Functions | 2 | 3 |
| Procedures with transactions | 2 | 4 |
| Views | 2 | 3 |
| Triggers | 2 | 3 |

### Logic in the database

| Type | Name | Purpose |
|---|---|---|
| Function | `fn_edad_paciente` | Patient's current age (no stored derived value) |
| Function | `fn_medico_disponible` | Checks schedule, active status and overlapping appointments |
| Function | `fn_total_facturado` | Total billed by a doctor in a date range |
| Procedure | `sp_agendar_cita` | Books with validations and a `FOR UPDATE` lock against concurrency |
| Procedure | `sp_atender_cita` | Consultation, prescription, payment and status in **one transaction** |
| Procedure | `sp_registrar_medico` | Creates a doctor and a Mon–Fri schedule in one transaction |
| Procedure | `sp_cambiar_estado_cita` | Cancels or marks a no-show following state rules |
| View | `vw_agenda_detallada` | Appointment + patient + doctor + specialty + payment |
| View | `vw_resumen_medico` | Appointments by status, no-show rate and billing per doctor |
| View | `vw_inventario_medicamentos` | Stock, prescribed units and low-stock alert |
| Trigger | `trg_auditoria_cita` | Audits creation and status/date changes, with the app user and the DB user |
| Trigger | `trg_validar_cita` | Blocks appointments in the past and changes to closed appointments |
| Trigger | `trg_descontar_stock` | Deducts inventory when prescribing and blocks if stock is insufficient |

Tested end to end: booking (and rejection of overlaps, out-of-hours and past dates), attending (consultation, prescription, payment and stock deduction), the **rollback** when stock runs out, cancellation, no-shows, auditing, reports and CRUD.

## Security and access control

- **Sessions:** passwords hashed with PBKDF2-SHA256, signed `HttpOnly` cookie, 15-minute inactivity timeout with an in-browser warning.
- **Brute-force protection:** 5 consecutive failed passwords lock the account for 15 minutes; admins can unlock it. New passwords need at least 10 characters with mixed case and a number.
- **RBAC with deny by default:** the permission matrix is in `app/src/permisos.py`, and the role is re-checked in the database on every request, so role changes and deactivations apply immediately.
- **Data minimization by role:** only the treating doctor and the patient can read the clinical history; the pharmacy sees only drug, quantity and instructions.
- **Access audit:** logins, failed attempts, denied access, clinical-history reads and role changes are stored in `auditoria_acceso`.

| Role | Demo account | Password | Can do |
|---|---|---|---|
| Admin | `demo` | `Demo2026!` | Everything: users, roles, permission matrix, access audit |
| Front desk | `recepcion` | `Recepcion2026!` | Scheduling and patient data; no clinical history or inventory |
| Doctor | `medico` | `Medico2026!` | Own appointments and patients, attend and prescribe |
| Pharmacy | `farmacia` | `Farmacia2026!` | Inventory and prescriptions to dispense (no clinical data) |
| Patient | `paciente` | `Paciente2026!` | Self-service portal: book, cancel and view own history |

Demo accounts use fictitious data and are never locked (their passwords are public). Anyone who signs up at `/login` becomes a Patient.

## Web interface

Served by the API container from `app/src/static/` (no front-end dependencies).

| Section | What it does | Database logic used |
|---|---|---|
| Home | KPIs, upcoming appointments, billing per doctor, stock alerts | `vw_resumen_medico`, `vw_agenda_detallada`, `vw_inventario_medicamentos` |
| Appointments | Filter, book free slots, attend with prescription, cancel, mark no-show, audit trail | `fn_medico_disponible`, `sp_agendar_cita`, `sp_atender_cita`, `sp_cambiar_estado_cita`, triggers |
| Patients | CRUD, search and appointment history | `fn_edad_paciente`, `vw_agenda_detallada` |
| Doctors | Cards with KPIs, CRUD, schedule, agenda and billing by range | `fn_total_facturado`, `vw_resumen_medico` |
| Pharmacy | Inventory, low-stock alert and restocking | `vw_inventario_medicamentos`, `trg_descontar_stock` |
| Reports | Daily billing, doctor performance, audit log and CSV export | `vw_resumen_medico`, `trg_auditoria_cita` |
| DB Lab | Live scenarios: double booking, rollback, past appointment, functions, auditing | `sp_*`, `fn_*`, `trg_*` |

Extras: light/dark theme, `Ctrl+K` command palette, weekly calendar, SVG charts and a **DB Activity** panel that shows which function, procedure, view or trigger ran for each action.

## Main endpoints

| Method | Route | Uses |
|---|---|---|
| GET/POST/PUT/PATCH/DELETE | `/especialidades`, `/medicos`, `/pacientes`, `/medicamentos`, `/horarios` | CRUD |
| GET | `/medicos/{id}/turnos-libres?fecha=` | `fn_medico_disponible` |
| GET | `/medicos/{id}/facturado?desde=&hasta=` | `fn_total_facturado` |
| GET | `/citas` (filters: status, doctor, patient, dates) | `vw_agenda_detallada` |
| POST | `/citas` | `sp_agendar_cita` + `trg_validar_cita` + `trg_auditoria_cita` |
| POST | `/citas/{id}/atender` | `sp_atender_cita` + `trg_descontar_stock` |
| POST | `/citas/{id}/cancelar`, `/citas/{id}/inasistencia` | `sp_cambiar_estado_cita` |
| GET | `/reportes/medicos`, `/reportes/inventario?solo_bajo=true` | `vw_resumen_medico`, `vw_inventario_medicamentos` |

Interactive API docs (Swagger) are available at `/docs`.

## Getting started

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker inside WSL: double-click `INICIAR_SIGEC.bat`).

```bash
docker compose up -d --build
```

Then open <http://localhost:8000> (landing), `/login`, `/app` (dashboard), `/docs` (Swagger) or `/health`.

```bash
docker compose logs -f api      # API logs
docker compose down             # stop (keeps data)
docker compose down -v          # stop and DELETE data (SQL scripts run again)
docker compose exec db psql -U sigec -d sigec   # SQL console
```

The seed (`sql/06_seed.sql`) loads 6 specialties, 8 doctors with schedules, 20 patients, 10 drugs and 29 appointments, with dates computed from the current day so the demo works any day. Cloud deployment steps are in [`docs/RAILWAY.md`](docs/RAILWAY.md) (in Spanish).

## Repository structure

```
├── docker-compose.yml, Dockerfile, railway.json
├── app/src/
│   ├── main.py         # FastAPI app, middleware, DB error handling
│   ├── auth.py         # sessions, sign-up, lockout
│   ├── permisos.py     # RBAC matrix
│   ├── db.py           # connection pool
│   ├── crud.py         # generic CRUD endpoint factory
│   ├── routers.py      # endpoints backed by fn, sp, vw and triggers
│   ├── schemas.py      # input validation
│   └── static/         # web interface
├── sql/                # 01_schema … 07_usuarios
└── docs/               # ER diagram, architecture, deliverable, demo script
```

## Team

Andrés Parejo · **Valeria Flórez** (data model, led the live demo) · Sara Ibañez · Víctor Mendoza · Santiago Molina
