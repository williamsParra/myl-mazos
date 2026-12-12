# MyL Deckbuilder — Primer Bloque (Espada Sagrada)

Aplicación web para construir, validar y analizar mazos de **Mitos y Leyendas (Primer Bloque)** enfocada en **Espada Sagrada** y sus extensiones (`espada-sagrada`, `cruzadas`, `espada_sagrada_aniversario`, `relatos_espada_sagrada_aniversario`).

## Arquitectura

- `docker-compose.yml`: PostgreSQL 16 con volumen persistente (puerto host `5433`).
- `server/`: Backend independiente en **Node.js + TypeScript + Express + `pg`** con migraciones SQL explícitas y sincronizador bajo demanda desde `api.myl.cl` hacia PostgreSQL.
- `client/`: Frontend independiente en **Vite + React + TypeScript + Tailwind CSS**.

## Inicio rápido

```bash
# 1. Levantar PostgreSQL
docker compose up -d

# 2. Configurar y levantar el backend
cd server
cp .env.example .env
npm install
npm run migrate
npm run sync:cards
npm run dev

# 3. Levantar el frontend (en otra terminal)
cd client
npm install
npm run dev
```
