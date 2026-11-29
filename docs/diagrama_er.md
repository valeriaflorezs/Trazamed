# Diagrama entidad-relación de Trazamed

GitHub renderiza este diagrama automáticamente. Para exportarlo como imagen
(`diagrama_er.png`), pegue el bloque en <https://mermaid.live> y descargue el PNG.

```mermaid
erDiagram
    ESPECIALIDAD ||--o{ MEDICO : "agrupa"
    MEDICO ||--o{ HORARIO_MEDICO : "tiene"
    MEDICO ||--o{ CITA : "atiende"
    PACIENTE ||--o{ CITA : "solicita"
    CITA ||--o| CONSULTA : "genera"
    CITA ||--o| PAGO : "se paga con"
    CONSULTA ||--o{ FORMULA_DETALLE : "receta"
    MEDICAMENTO ||--o{ FORMULA_DETALLE : "incluido en"
    CITA ||..o{ AUDITORIA_CITA : "registra cambios (trigger)"

    ESPECIALIDAD {
        int id_especialidad PK
        varchar nombre UK
        text descripcion
        numeric valor_consulta
    }
    MEDICO {
        int id_medico PK
        varchar documento UK
        varchar nombres
        varchar apellidos
        varchar registro_medico UK
        varchar email UK
        varchar telefono
        int id_especialidad FK
        boolean activo
    }
    PACIENTE {
        int id_paciente PK
        varchar tipo_documento UK
        varchar documento UK
        varchar nombres
        varchar apellidos
        date fecha_nacimiento
        char sexo
        varchar telefono
        varchar email
        varchar direccion
        timestamp fecha_registro
    }
    HORARIO_MEDICO {
        int id_horario PK
        int id_medico FK
        smallint dia_semana
        time hora_inicio
        time hora_fin
    }
    CITA {
        int id_cita PK
        int id_paciente FK
        int id_medico FK
        timestamp fecha_hora
        smallint duracion_min
        varchar motivo
        varchar estado
        timestamp fecha_creacion
    }
    CONSULTA {
        int id_consulta PK
        int id_cita FK,UK
        text diagnostico
        text observaciones
        timestamp fecha_atencion
    }
    MEDICAMENTO {
        int id_medicamento PK
        varchar nombre UK
        varchar presentacion
        int stock
        int stock_minimo
        numeric precio_unitario
    }
    FORMULA_DETALLE {
        int id_consulta PK,FK
        int id_medicamento PK,FK
        int cantidad
        varchar indicaciones
    }
    PAGO {
        int id_pago PK
        int id_cita FK,UK
        numeric valor
        numeric valor_medicamentos
        varchar metodo
        timestamp fecha_pago
    }
    AUDITORIA_CITA {
        bigint id_auditoria PK
        int id_cita
        varchar operacion
        varchar estado_anterior
        varchar estado_nuevo
        timestamp fecha_anterior
        timestamp fecha_nueva
        varchar usuario_bd
        varchar usuario_app
        timestamp fecha_evento
    }
```
