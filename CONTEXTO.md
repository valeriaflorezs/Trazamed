# Contexto del proyecto Trazamed (léame primero)

**Curso:** Bases de Datos 2424, Universidad del Norte. Equipo de 5 integrantes.
**Entrega del repositorio y sustentación:** 01/12/2026 (15 a 20 min + 5 min de preguntas; hablan todos).

## Qué pide el enunciado y dónde está cada cosa

| Requisito | Mínimo | En Trazamed | Archivo |
|---|---|---|---|
| Modelo normalizado (3FN) | 6 tablas | 10 tablas | `sql/01_schema.sql`, `docs/diagrama_er.png` |
| Contenedores | APP + BD con docker-compose | `sigec_api` + `sigec_db`, red interna y volumen | `docker-compose.yml` |
| API REST con CRUD | 1 API | FastAPI con CRUD y endpoints que usan la lógica de la BD | `app/src/` |
| Funciones | 2 | 3 | `sql/02_functions.sql` |
| Procedimientos con transacciones | 2 | 4 | `sql/03_procedures.sql` |
| Vistas (una con varias tablas) | 2 | 3 | `sql/04_views.sql` |
| Triggers justificados | 2 | 3 | `sql/05_triggers.sql` |
| Datos de prueba | seed | 20 pacientes, 8 médicos, 29 citas | `sql/06_seed.sql` |
| README | sí | sí | `README.md` |
| Documento (máx. 5 páginas) | sí | Word con diagramas | `docs/Documento_Tecnico_SIGEC.docx` |
| Demo en vivo | sí | interfaz web + guion | `http://localhost:8000`, `docs/guion_demo.md` |

Extra: **interfaz web** propia (`app/src/static/`), servida por el contenedor de la API.

## Cómo ejecutarlo

- **Con Docker Desktop:** dentro de esta carpeta, ejecutar `docker compose up -d --build` y abrir <http://localhost:8000> (landing). Entrar con `demo` / `Demo2026!` o crear una cuenta.
- **Con Docker dentro de WSL (sin Docker Desktop):** doble clic en `INICIAR_SIGEC.bat`.
  No cierre la ventana de logs, porque si se cierra WSL se apaga. Para detener todo: `DETENER_SIGEC.bat`.
- **Reiniciar los datos de prueba:** `docker compose down -v` y luego levantar de nuevo.
  Los scripts SQL solo se ejecutan cuando el volumen está vacío.

## Estado actual

- Probado de punta a punta: los scripts SQL cargan sin errores. También funcionan agendar
  (y el rechazo de cruces, citas fuera de horario y fechas pasadas), atender (consulta,
  fórmula, pago y descuento de stock), el **rollback** cuando falta stock, cancelar,
  inasistencia, auditoría, reportes, CRUD y todas las pantallas de la interfaz.
- El historial de git está incluido (carpeta `.git`).

## Pendientes del equipo

1. **Subir a GitHub:** crear un repositorio vacío y ejecutar
   `git remote add origin https://github.com/USUARIO/sigec.git` y luego `git push -u origin main`.
2. **Revisar los nombres del equipo** (Andrés Parejo, Valeria Flórez, Sara Ibañez, Víctor Mendoza y Santiago Molina) en `README.md` y en el documento Word
   (o en `docs/documento_tecnico.md`, y después regenerar el .docx con `python docs/md_a_docx.py docs/documento_tecnico.md docs/Documento_Tecnico_SIGEC.docx`).
3. **Agregar las lecciones aprendidas propias** en la sección 7 del documento.
4. **Ensayar la demo** con `docs/guion_demo.md`. Repartición sugerida para la sustentación:

| Integrante | Parte | Tiempo |
|---|---|---|
| Andrés Parejo | Problema y alcance | 2 min |
| Valeria Flórez | Modelo de datos (diagrama ER, 3FN) | 3 min |
| Sara Ibañez | Arquitectura y contenedores | 3 min |
| Víctor Mendoza | Funciones y procedimientos | 2 min |
| Santiago Molina | Vistas y triggers | 2 min |
| Todo el equipo (conduce Valeria) | Demo en vivo + conclusiones y lecciones | 4 + 2 min |

## Tips para la demo

- Agende citas para **la semana siguiente**, de lunes a viernes, entre 8:00 y 12:00 o entre 14:00 y 18:00.
- **Mostrar una regla de negocio:** intente agendar dos veces el mismo turno; la base de datos lo rechaza.
- **Mostrar el rollback:** atienda una cita recetando 500 unidades de *Betametasona*. Sale el
  error "Stock insuficiente" y la cita sigue *Programada*, sin consulta ni pago.
- **Mostrar los roles:** entre como `farmacia` (solo ve fórmulas sin diagnóstico), luego como `medico` (solo sus citas) y como `paciente`
  (solo su historia). Con `demo` abra **Usuarios**: matriz de permisos, cambio de rol y registro de accesos denegados.
- **Mostrar la auditoría:** en "Ver" de cualquier cita aparece el historial que registra el trigger, con el operador que hizo el cambio.
- **Atender:** solo se atienden citas de hoy o anteriores (hay 4 de hoy en el seed). La inasistencia solo se puede marcar cuando la hora ya pasó.
- **Laboratorio BD** (menú lateral): ejecuta en vivo doble reserva, rollback, atender cita futura, cita en el pasado y funciones.
- **Mostrar los contenedores:** `docker compose ps`.
