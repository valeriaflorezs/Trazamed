# Guion de la demo en vivo (unos 4 minutos)

Abra la aplicación en <http://localhost:8000> (o el Swagger en <http://localhost:8000/docs> para mostrar la API).
Para elegir fechas, use **la semana siguiente** al día de la sustentación
(lunes a viernes, entre 08:00 y 12:00 o entre 14:00 y 18:00).

## 0. Todo está arriba
- `GET /health`: la API responde y muestra la versión de PostgreSQL.
- Opcional, en una terminal: `docker compose ps` muestra los dos contenedores.

## 1. Ver turnos libres (función)
- `GET /medicos/1/turnos-libres?fecha=<lunes próximo>`.
- La lista **no incluye las 08:00**, porque ese turno ya está ocupado en los datos de prueba.

## 2. Agendar una cita (procedimiento + triggers)
- `POST /citas`:
  ```json
  { "id_paciente": 5, "id_medico": 1, "fecha_hora": "<lunes próximo>T10:00:00", "motivo": "Dolor de cabeza" }
  ```
- Responde 201 con la cita completa, que se arma desde la vista `vw_agenda_detallada`.

## 3. Intentar el mismo turno con otro paciente (regla de negocio)
- Repita el `POST /citas` con `"id_paciente": 8`.
- Responde **400**: *"El médico 1 no está disponible..."*. La validación ocurre en la BD.
- Pruebe con una fecha pasada: el trigger `trg_validar_cita` la rechaza.

## 4. Atender la cita (transacción completa)
- `POST /citas/{id}/atender`:
  ```json
  { "diagnostico": "Migraña sin aura", "metodo_pago": "TARJETA",
    "medicamentos": [{ "id_medicamento": 1, "cantidad": 10, "indicaciones": "1 cada 8 horas" }] }
  ```
- `GET /reportes/inventario`: el Acetaminofén bajó 10 unidades (`trg_descontar_stock`).

## 5. Demostrar el ROLLBACK
- Agende otra cita y atiéndala pidiendo `"id_medicamento": 9, "cantidad": 500`.
- Responde **400**: *"Stock insuficiente..."*.
- `GET /citas/{id}`: la cita sigue **PROGRAMADA** y no hay consulta ni pago. La transacción se revirtió completa.

## 6. Auditoría y reportes
- `GET /citas/{id}/auditoria`: muestra la creación y el cambio a ATENDIDA, registrados por el trigger.
- `GET /reportes/medicos`: inasistencias y facturación por médico (vista).
- `GET /medicos/1/facturado?desde=2026-01-01&hasta=2026-12-31`: total facturado (función).

## 7. Persistencia (si sobra tiempo)
- `docker compose restart`, y después `GET /citas`: los datos siguen ahí gracias al volumen `pgdata`.
