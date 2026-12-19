# MyL Deckbuilder — Primer Bloque

Aplicación web full-stack para construir, validar y analizar mazos de **Mitos y Leyendas (Primer Bloque)** cubriendo las 4 ediciones oficiales (**Espada Sagrada**, **Helénica**, **Hijos de Daana** y **Dominios de Ra**), sus 12 razas oficiales y los lanzamientos modernos 2024–2026.

## Funcionalidades principales

- **Constructor y gestor de mazos**: búsqueda avanzada por edición, raza, tipo, coste, fuerza, subtipo, estado en banlist y texto de habilidad, con soporte de arrastrar y soltar e importación/exportación en texto.
- **Validador de formatos**: validación en tiempo real para **Racial Edición (TAR/DAR)**, **Racial Libre** y **Libre**, contemplando límites de copias, cartas Únicas, Mercenarios, Oros básicos y Oro Inicial.
- **Analizador de sinergias y analítica**: detección de combos y motores multicarta, clasificación semántica de roles, diagnóstico de curva/economía y simulador estadístico de manos iniciales.
- **Sincronización unificada de catálogo y banlist**: pipeline transaccional hacia PostgreSQL con deduplicación canónica y respaldo local.

## Arquitectura

- `docker-compose.yml`: PostgreSQL 16 (`postgres:16-alpine`) con volumen persistente `myl_pg_data` expuesto en el puerto host `5433` (para no chocar con instalaciones locales en `5432`).
- `server/`: Backend en **Node.js + TypeScript + Express 5 + `pg` + Zod** con migraciones SQL explícitas (`server/src/db/migrations/`), sincronizador de catálogo/banlist y motor de análisis.
- `client/`: Frontend en **React 19 + TypeScript + Vite 6 + Tailwind CSS 4** con proxy automático hacia el backend (`/api` y `/assets`).

## Requisitos previos

Para instalar y ejecutar el proyecto en otro equipo necesitas:

- **Node.js** `20+` (recomendado `22 LTS`) y **npm** `10+`.
- **Docker** y **Docker Compose** (v2, comando `docker compose`).
- **Conexión a internet** para la primera sincronización del catálogo (`npm run sync:cards`), ya que los snapshots locales en `server/data/snapshots/` no se suben al repositorio.

> **Nota:** El repositorio incluye la base de datos pre-poblada en `server/data/seed/catalog-seed.sql.gz` (montada automáticamente en `/docker-entrypoint-initdb.d/` al levantar `docker compose up -d` en un entorno limpio), además de `server/data/card-semantics-llm.json` y los respaldos gráficos de `server/public/assets/cards/crpb26/`. Por lo tanto, no necesitas ejecutar `npm run sync:cards` ni `npm run dedupe:arts` en la primera instalación salvo que quieras refrescar novedades posteriores.

## Instalación y puesta en marcha

```bash
# 1. Clonar el repositorio
git clone <URL_DEL_REPOSITORIO>
cd myl-deckbuilder

# 2. Levantar PostgreSQL 16 con Docker
docker compose up -d
```

Espera unos segundos a que el contenedor `myl-deckbuilder-db` pase su healthcheck (puedes verificar con `docker compose ps`).

```bash
# 3. Configurar e inicializar el backend
cd server
cp .env.example .env
npm install
npm run migrate
npm run sync:cards
npm run dev
```

En una **segunda terminal**, levanta el frontend:

```bash
# 4. Instalar y levantar el frontend
cd client
npm install
npm run dev
```

Una vez levantados ambos servicios:

- **Aplicación web**: `http://localhost:5173`
- **API Backend**: `http://localhost:4000`
- **Healthcheck API + DB**: `http://localhost:4000/api/health`

## Variables de entorno

El archivo `server/.env` se crea a partir de `server/.env.example`:

| Variable | Valor por defecto | Descripción |
| --- | --- | --- |
| `PORT` | `4000` | Puerto donde escucha el backend Express. |
| `DATABASE_URL` | `postgres://myl_user:myl_password@localhost:5433/myl_deckbuilder` | Cadena de conexión a PostgreSQL. |
| `CORS_ORIGIN` | `http://localhost:5173` | Origen permitido para peticiones CORS desde el frontend. |
| `MYL_API_BASE_URL` | `https://api.myl.cl` | URL base de la API oficial de Mitos y Leyendas. |

El archivo `docker-compose.yml` también acepta variables opcionales en tu entorno (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`) si necesitas cambiar credenciales o el puerto host `5433`. Recuerda mantenerlos alineados con `DATABASE_URL` en `server/.env`.

## Fuentes de datos: Cartas y TAR / DAR

El sincronizador (`server/src/services/syncService.ts` y `server/src/services/banlistService.ts`) consolida y deduplica el catálogo de Primer Bloque combinando fuentes públicas, APIs oficiales y suplementos transcritos de los Oráculos oficiales:

### 1. Catálogo de cartas e imágenes

- **Reiko Deckbuilder PBX** (`https://reikodeckbuilder.netlify.app/cards.js`): fuente base principal para las 4 ediciones clásicas de Primer Bloque (**Espada Sagrada**, **Helénica**, **Hijos de Daana** y **Dominios de Ra**).
- **API oficial de Mitos y Leyendas (`https://api.myl.cl`)**: aporta la edición **Leyendas Primer Bloque 4.0** (`/cards/edition/lpb_4.0`), IDs canónicos de razas/tipos, imágenes de cartas LPB 4.0 y logos oficiales de las ediciones.
- **ElMeta (`https://api-deck-myl.onrender.com/cartas` y `https://elmeta.cl/images`)**: complementa el catálogo con kits y productos modernos 2024–2026 (Toolkits PB 2025/2026, Lootbox PB 2024–2026, Colmillos de Avalón / Inframundo, Kit de Batalla de Ra, 25 Aniversario PB, etc.) y sus imágenes WebP.
- **Suplementos curados desde Oráculos oficiales (`blog.myl.cl`)**:
  - `server/src/data/kitRacial2026.ts`: Colecciones Raciales Primer Bloque 2026 Parte 1 (`CRPB26`), cartas Buy-a-Box y promocionales de lanzamiento (transcritas desde el Oráculo oficial PDF), con respaldo local de imágenes en `server/public/assets/cards/crpb26/`.
  - `server/src/data/kitsBatallaAndJo2026.ts`: Kits de Batalla Draco y Sidhe (LPB 4.0), cartas exclusivas de Temporada Juego Organizado 2026, faltantes de CRPB26 y Reworks 25 Años.
  - `server/src/data/missingAbilities2025_2026.ts`: textos de habilidad transcritos desde los Oráculos oficiales (Toolkit 2026, Lootbox 2025, Colmillos, etc.) para cartas modernas cuya habilidad venía vacía en fuentes de terceros.

### 2. TAR / DAR (Banlist oficial Racial Edición)

- **Fuente oficial**: se consulta directamente a la API REST de WordPress del **Blog Oficial de Mitos y Leyendas** (`https://blog.myl.cl/wp-json/wp/v2/posts/21514`, página pública: [Banlist Racial Edición Primer Bloque](https://blog.myl.cl/banlist-racial-edicion-primer-bloque/)).
- **Cobertura**: parsea automáticamente las reglas vigentes para las 4 ediciones de Primer Bloque (**Prohibidas / 0 copias**, **Limitadas a 1 copia**, **Limitadas a 2 copias** y excepciones especiales), normalizando alias de nombres entre las distintas bases de cartas.
- **Resiliencia**: guarda un snapshot local tras cada sincronización exitosa y cuenta con un **fallback verificado** integrado en `server/src/services/banlistService.ts` en caso de caída temporal del blog oficial.

### 3. Snapshots y modo offline

- Cada ejecución exitosa de `npm run sync:cards` guarda copias JSON en `server/data/snapshots/` (carpeta ignorada por Git).
- Si ya sincronizaste al menos una vez en tu equipo y quieres volver a poblar la base de datos sin conexión a internet, puedes ejecutar:

```bash
cd server
npm run sync:cards -- --offline
```

## Scripts disponibles

### Backend (`server/`)

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Levanta el servidor en modo desarrollo con recarga automática (`tsx watch`). |
| `npm run migrate` | Ejecuta las migraciones SQL pendientes en `server/src/db/migrations/`. |
| `npm run sync:cards` | Sincroniza el catálogo completo de Primer Bloque y la banlist TAR/DAR hacia PostgreSQL. |
| `npm run test` | Ejecuta la suite de tests unitarios y de dominio (`node:test` vía `tsx`). |
| `npm run typecheck` | Verifica tipos de TypeScript sin emitir archivos. |
| `npm run build` | Compila el backend a `server/dist/`. |
| `npm run start` | Ejecuta el backend compilado (`node dist/index.js`). |
| `npm run enrich:semantics` | Script opcional para regenerar o ampliar la caché semántica `server/data/card-semantics-llm.json`. |

### Frontend (`client/`)

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Levanta el servidor de desarrollo de Vite en `http://localhost:5173`. |
| `npm run build` | Verifica tipos y genera el bundle de producción en `client/dist/`. |
| `npm run typecheck` | Verifica tipos de TypeScript sin emitir archivos. |
| `npm run preview` | Previsualiza localmente el build de producción. |

## Solución de problemas comunes

- **No conecta a PostgreSQL al iniciar o migrar**: confirma que Docker esté corriendo y que el contenedor esté saludable (`docker compose ps`). Si acabas de ejecutar `docker compose up -d`, espera 5–10 segundos y vuelve a intentar `npm run migrate`.
- **Puerto `5433`, `4000` o `5173` en uso**: ajusta `POSTGRES_PORT` al levantar Docker y actualiza `DATABASE_URL` o `PORT` en `server/.env` (y `client/vite.config.ts` si cambias el puerto del backend).
- **El catálogo aparece vacío en la web**: asegúrate de haber ejecutado `npm run sync:cards` dentro de `server/` después de `npm run migrate`.

## Aviso

Este es un proyecto comunitario y sin fines de lucro. **Mitos y Leyendas**, sus ediciones, ilustraciones y nombres de cartas pertenecen a sus respectivos propietarios.
