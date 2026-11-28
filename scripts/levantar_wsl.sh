#!/usr/bin/env bash
# Levanta SIGEC usando el Docker instalado dentro de WSL (sin Docker Desktop).
set -e
cd "$(dirname "$0")/.."
if ! docker info >/dev/null 2>&1; then
  service docker start >/dev/null 2>&1 || (dockerd >/tmp/dockerd.log 2>&1 &)
  for i in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi
docker compose up -d --build
for i in $(seq 60); do curl -sf http://localhost:8000/health >/dev/null && break; sleep 1; done
echo "SIGEC listo: http://localhost:8000/docs"
