# Regla de Repositorio — Seed Actualizado de Base de Datos Docker

Siempre que se realicen cambios en la base de datos del catálogo (migraciones SQL, cartas, suplementos, variantes multi-arte, deduplicación visual `dHash` o banlist TAR/DAR) antes de hacer commit/push:

1. **Mantener actualizado el seed de Docker**: regenerar `server/data/seed/catalog-seed.sql.gz` ejecutando desde `server/`:
   ```bash
   npm run db:export-seed
   ```
   Este archivo se monta automáticamente en `/docker-entrypoint-initdb.d/01-catalog-seed.sql.gz` dentro de `docker-compose.yml`, de modo que cualquier instalación limpia con `docker compose up -d` arranque con todo el catálogo, variantes y banlist ya cargados sin necesidad de correr `sync:cards` ni `dedupe:arts`.

2. **Nunca incluir mazos personales ni feedback privado**: el dump debe excluir siempre los datos de las tablas personales del usuario:
   - `--exclude-table-data=public.decks`
   - `--exclude-table-data=public.deck_cards`
   - `--exclude-table-data=public.deck_snapshots`
   - `--exclude-table-data=public.deck_maybeboard_cards`
   - `--exclude-table-data=public.combo_feedback`
   - `--exclude-table-data=public.inventory_items`

3. **Verificar antes del commit**: confirmar que el archivo comprimido no contiene mazos personales y que el esquema de tablas vacías (`decks`, `deck_cards`, `combo_feedback`) sí está incluido.
