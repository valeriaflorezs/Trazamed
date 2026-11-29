# Imagen para desplegar en Railway (o cualquier nube) desde la RAÍZ del repo.
# Empaqueta la API + interfaz + scripts SQL; la BD es el Postgres de Railway.
# (Con docker-compose local se sigue usando app/Dockerfile.)
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TZ=America/Bogota SQL_DIR=/app/sql
WORKDIR /app
COPY app/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app/src/ ./src/
COPY sql/ ./sql/
RUN useradd --system --no-create-home --uid 10001 trazamed
USER trazamed
# Railway inyecta PORT; en local cae a 8000.
CMD ["sh", "-c", "uvicorn src.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
