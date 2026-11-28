"""Generador de routers CRUD (GET, POST, PUT, PATCH, DELETE) para una tabla.

Evita repetir el mismo código para especialidades, médicos, pacientes,
medicamentos y horarios. Los nombres de tabla y columnas se insertan con
psycopg.sql.Identifier y los valores como parámetros, así que no hay riesgo de
inyección SQL.
"""
from fastapi import APIRouter, HTTPException, Query, Response
from psycopg import sql
from pydantic import BaseModel

from .db import consultar, consultar_uno, ejecutar
from .schemas import parcial


def crear_router_crud(
    *,
    prefijo: str,
    tabla: str,
    pk: str,
    modelo: type[BaseModel],
    etiqueta: str,
    orden: str | None = None,
) -> APIRouter:
    router = APIRouter(prefix=f"/{prefijo}", tags=[etiqueta])
    modelo_parcial = parcial(modelo)
    t = sql.Identifier(tabla)
    id_col = sql.Identifier(pk)
    orden_col = sql.Identifier(orden or pk)
    nombre = tabla.replace("_", " ")

    def _no_encontrado(id_: int):
        raise HTTPException(status_code=404, detail=f"No existe {nombre} con id {id_}")

    @router.get("", summary=f"Listar {prefijo}")
    def listar(limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
        q = sql.SQL("SELECT * FROM {} ORDER BY {} LIMIT %s OFFSET %s").format(t, orden_col)
        return consultar(q, (limit, offset))

    @router.get("/{id_}", summary=f"Obtener un registro de {prefijo}")
    def obtener(id_: int):
        fila = consultar_uno(sql.SQL("SELECT * FROM {} WHERE {} = %s").format(t, id_col), (id_,))
        return fila or _no_encontrado(id_)

    @router.post("", status_code=201, summary=f"Crear en {prefijo}")
    def crear(datos: modelo):  # type: ignore[valid-type]
        valores = datos.model_dump()
        q = sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING *").format(
            t,
            sql.SQL(", ").join(map(sql.Identifier, valores)),
            sql.SQL(", ").join(sql.Placeholder() * len(valores)),
        )
        return consultar_uno(q, list(valores.values()))

    def _actualizar(id_: int, valores: dict):
        if not valores:
            raise HTTPException(status_code=400, detail="No se enviaron campos para actualizar")
        q = sql.SQL("UPDATE {} SET {} WHERE {} = %s RETURNING *").format(
            t,
            sql.SQL(", ").join(
                sql.SQL("{} = %s").format(sql.Identifier(col)) for col in valores
            ),
            id_col,
        )
        fila = consultar_uno(q, [*valores.values(), id_])
        return fila or _no_encontrado(id_)

    @router.put("/{id_}", summary=f"Reemplazar un registro de {prefijo}")
    def reemplazar(id_: int, datos: modelo):  # type: ignore[valid-type]
        return _actualizar(id_, datos.model_dump())

    @router.patch("/{id_}", summary=f"Actualizar parcialmente un registro de {prefijo}")
    def actualizar(id_: int, datos: modelo_parcial):  # type: ignore[valid-type]
        return _actualizar(id_, datos.model_dump(exclude_unset=True))

    @router.delete("/{id_}", status_code=204, summary=f"Eliminar un registro de {prefijo}")
    def eliminar(id_: int):
        if ejecutar(sql.SQL("DELETE FROM {} WHERE {} = %s").format(t, id_col), (id_,)) == 0:
            _no_encontrado(id_)
        return Response(status_code=204)

    return router
