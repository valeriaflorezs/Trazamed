"""Modelos de entrada (validación de datos) de la API."""
from datetime import date, datetime, time
from decimal import Decimal
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, create_model


def parcial(modelo: type[BaseModel]) -> type[BaseModel]:
    """Crea una versión del modelo con todos los campos opcionales (para PATCH)."""
    campos = {
        nombre: (Optional[campo.annotation], None)
        for nombre, campo in modelo.model_fields.items()
    }
    return create_model(f"{modelo.__name__}Parcial", **campos)


# ---------------------------------------------------------------- catálogos
class Especialidad(BaseModel):
    nombre: str = Field(max_length=80, examples=["Neurología"])
    descripcion: Optional[str] = None
    valor_consulta: Decimal = Field(ge=0, examples=[130000])


class Medico(BaseModel):
    documento: str = Field(max_length=20)
    nombres: str = Field(max_length=80)
    apellidos: str = Field(max_length=80)
    registro_medico: str = Field(max_length=30)
    email: str = Field(max_length=120)
    telefono: Optional[str] = None
    id_especialidad: int
    activo: bool = True


class Paciente(BaseModel):
    tipo_documento: Literal["CC", "TI", "CE", "PA", "RC"]
    documento: str = Field(max_length=20)
    nombres: str = Field(max_length=80)
    apellidos: str = Field(max_length=80)
    fecha_nacimiento: date
    sexo: Optional[Literal["M", "F", "O"]] = None
    telefono: Optional[str] = None
    email: Optional[str] = None
    direccion: Optional[str] = None


class Medicamento(BaseModel):
    nombre: str = Field(max_length=120)
    presentacion: Optional[str] = None
    stock: int = Field(ge=0)
    stock_minimo: int = Field(default=10, ge=0)
    precio_unitario: Decimal = Field(ge=0)


class Horario(BaseModel):
    id_medico: int
    dia_semana: int = Field(ge=1, le=7, description="1 = lunes ... 7 = domingo")
    hora_inicio: time
    hora_fin: time


# ---------------------------------------------------------------- citas
class CitaNueva(BaseModel):
    id_paciente: int = Field(examples=[5])
    id_medico: int = Field(examples=[1])
    fecha_hora: datetime = Field(examples=["2026-12-07T10:00:00"])
    motivo: Optional[str] = Field(default=None, examples=["Dolor de cabeza frecuente"])
    duracion_min: int = Field(default=30, ge=10, le=120)


class ItemFormula(BaseModel):
    id_medicamento: int
    cantidad: int = Field(gt=0)
    indicaciones: Optional[str] = None


class AtencionCita(BaseModel):
    diagnostico: str = Field(examples=["Migraña sin aura"])
    observaciones: Optional[str] = None
    metodo_pago: Literal["EFECTIVO", "TARJETA", "TRANSFERENCIA", "EPS"] = "EPS"
    medicamentos: List[ItemFormula] = Field(
        default_factory=list,
        examples=[[{"id_medicamento": 1, "cantidad": 10, "indicaciones": "1 cada 8 horas"}]],
    )
