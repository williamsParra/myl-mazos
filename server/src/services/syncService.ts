import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { pool } from "../db/pool.js";
import {
  classifyPrimerBloqueCard,
  cleanText,
  formatCardName,
  normalizeCardName,
  parseNullableInt,
} from "../domain/cardClassifier.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOTS_DIR = path.resolve(__dirname, "../../data/snapshots");

const GOLD_TYPE_ID = 5;
const ALLY_TYPE_ID = 1;

export const ESPADA_SAGRADA_EDITION_SLUGS = [
  "espada-sagrada",
  "cruzadas",
  "espada_sagrada_aniversario",
  "extensiones_pb_2023",
] as const;

interface RawLookup {
  id: string;
  slug: string;
  name: string;
}

interface RawEdition {
  id: string;
  slug: string;
  title: string;
  image?: string;
  date_release?: string;
}

interface RawCard {
  id: string;
  edid: string;
  slug: string;
  name: string;
  rarity: string;
  race: string;
  type: string;
  keywords?: string;
  cost?: string | null;
  damage?: string | null;
  ability?: string | null;
  flavour?: string | null;
  ed_edid: string;
  ed_slug: string;
}

interface RawEditionPayload {
  status: string;
  code?: number;
  races?: RawLookup[];
  rarities?: RawLookup[];
  types?: RawLookup[];
  edition?: RawEdition;
  cards?: RawCard[];
}

export interface EditionSyncSummary {
  slug: string;
  editionId: number;
  title: string;
  cardsSynced: number;
  skippedCards: number;
  source: "remote" | "snapshot";
}

export interface SyncReport {
  editions: EditionSyncSummary[];
  totalCardsSynced: number;
  syncedAt: string;
}

function assertValidPayload(slug: string, payload: unknown): asserts payload is RawEditionPayload {
  if (!payload || typeof payload !== "object") {
    throw new Error(`Payload vacío o inválido para la edición '${slug}'`);
  }
  const p = payload as RawEditionPayload;
  if (p.status !== "OK" || !p.edition || !Array.isArray(p.cards)) {
    throw new Error(`Respuesta inválida para la edición '${slug}': ${p.status ?? "unknown"}`);
  }
  const editionId = parseNullableInt(p.edition.id);
  if (editionId === null) {
    throw new Error(`ID de edición inválido para '${slug}': ${String(p.edition.id)}`);
  }
}

async function writeSnapshotAtomic(snapshotPath: string, payload: RawEditionPayload): Promise<void> {
  await fs.mkdir(SNAPSHOTS_DIR, { recursive: true });
  const tmpPath = `${snapshotPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), "utf8");
  await fs.rename(tmpPath, snapshotPath);
}

async function fetchEditionPayload(
  slug: string,
  options?: { preferSnapshot?: boolean },
): Promise<{ payload: RawEditionPayload; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, `${slug}.json`);

  if (options?.preferSnapshot) {
    try {
      const content = await fs.readFile(snapshotPath, "utf8");
      const raw: unknown = JSON.parse(content);
      assertValidPayload(slug, raw);
      return { payload: raw, source: "snapshot" };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        console.warn(`Snapshot local inválido para '${slug}', reintentando remoto:`, err);
      }
    }
  }

  const url = `${env.mylApiBaseUrl}/cards/edition/${encodeURIComponent(slug)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "myl-deckbuilder-sync/1.0",
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} al consultar ${url}`);
  }

  const payload: unknown = await response.json();
  assertValidPayload(slug, payload);
  await writeSnapshotAtomic(snapshotPath, payload);

  return { payload, source: "remote" };
}

export async function syncEditionsToDatabase(
  slugs: readonly string[] = ESPADA_SAGRADA_EDITION_SLUGS,
  options?: { preferSnapshot?: boolean },
): Promise<SyncReport> {
  const summaries: EditionSyncSummary[] = [];
  let totalCardsSynced = 0;

  for (const slug of slugs) {
    const { payload, source } = await fetchEditionPayload(slug, options);
    const edition = payload.edition!;
    const editionId = parseNullableInt(edition.id)!;
    const cards = payload.cards ?? [];

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // Garantizar lookups mínimos para evitar violaciones FK ante datos faltantes
      await client.query(
        `INSERT INTO card_types (id, slug, name) VALUES (1, 'aliado', 'Aliado') ON CONFLICT (id) DO NOTHING`,
      );
      await client.query(
        `INSERT INTO races (id, slug, name) VALUES (0, 'noraza', 'Sin Raza') ON CONFLICT (id) DO NOTHING`,
      );
      await client.query(
        `INSERT INTO rarities (id, slug, name) VALUES (0, 'promo', 'Promocional') ON CONFLICT (id) DO NOTHING`,
      );

      const validTypeIds = new Set<number>([1]);
      for (const t of payload.types ?? []) {
        const id = parseNullableInt(t.id);
        if (id === null) continue;
        validTypeIds.add(id);
        await client.query(
          `INSERT INTO card_types (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [id, t.slug, t.name],
        );
      }

      const validRaceIds = new Set<number>([0]);
      for (const r of payload.races ?? []) {
        const id = parseNullableInt(r.id);
        if (id === null) continue;
        validRaceIds.add(id);
        await client.query(
          `INSERT INTO races (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [id, r.slug, r.name],
        );
      }

      const validRarityIds = new Set<number>([0]);
      for (const rar of payload.rarities ?? []) {
        const id = parseNullableInt(rar.id);
        if (id === null) continue;
        validRarityIds.add(id);
        await client.query(
          `INSERT INTO rarities (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [id, rar.slug, rar.name],
        );
      }

      await client.query(
        `INSERT INTO editions (id, slug, title, image_url, release_date, synced_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           title = EXCLUDED.title,
           image_url = EXCLUDED.image_url,
           release_date = EXCLUDED.release_date,
           synced_at = NOW()`,
        [
          editionId,
          edition.slug,
          edition.title,
          edition.image ?? null,
          edition.date_release ?? null,
        ],
      );

      let syncedInEdition = 0;
      let skippedCards = 0;

      for (const rawCard of cards) {
        const cardId = parseNullableInt(rawCard.id);
        if (cardId === null || !rawCard.edid || !rawCard.name) {
          skippedCards += 1;
          continue;
        }

        const parsedType = parseNullableInt(rawCard.type);
        const parsedRace = parseNullableInt(rawCard.race);
        const parsedRarity = parseNullableInt(rawCard.rarity);

        const typeId = parsedType !== null && validTypeIds.has(parsedType) ? parsedType : 1;
        const raceId = parsedRace !== null && validRaceIds.has(parsedRace) ? parsedRace : 0;
        const rarityId = parsedRarity !== null && validRarityIds.has(parsedRarity) ? parsedRarity : 0;

        const keywordsMask = parseNullableInt(rawCard.keywords) ?? 0;
        const ability = cleanText(rawCard.ability);
        const flavour = cleanText(rawCard.flavour);
        const formattedName = formatCardName(rawCard.name);
        const normalizedName = normalizeCardName(rawCard.name);
        const isGold = typeId === GOLD_TYPE_ID;
        const cost = isGold ? null : parseNullableInt(rawCard.cost);
        const damage = typeId === ALLY_TYPE_ID ? parseNullableInt(rawCard.damage) : null;

        const classification = classifyPrimerBloqueCard({
          typeId,
          rarityId,
          ability,
          keywordsMask,
        });

        const imageEditionId = encodeURIComponent(rawCard.ed_edid || String(editionId));
        const imageEdid = encodeURIComponent(rawCard.edid);
        const imageUrl = `${env.mylApiBaseUrl}/static/cards/${imageEditionId}/${imageEdid}.png`;

        await client.query(
          `INSERT INTO cards (
             id, edid, slug, name, normalized_name,
             edition_id, type_id, race_id, rarity_id,
             cost, damage, ability, flavour,
             keywords_mask, is_unique, is_basic_gold, max_copies,
             image_url, raw_json, updated_at
           )
           VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9,
             $10, $11, $12, $13,
             $14, $15, $16, $17,
             $18, $19::jsonb, NOW()
           )
           ON CONFLICT (id) DO UPDATE SET
             edid = EXCLUDED.edid,
             slug = EXCLUDED.slug,
             name = EXCLUDED.name,
             normalized_name = EXCLUDED.normalized_name,
             edition_id = EXCLUDED.edition_id,
             type_id = EXCLUDED.type_id,
             race_id = EXCLUDED.race_id,
             rarity_id = EXCLUDED.rarity_id,
             cost = EXCLUDED.cost,
             damage = EXCLUDED.damage,
             ability = EXCLUDED.ability,
             flavour = EXCLUDED.flavour,
             keywords_mask = EXCLUDED.keywords_mask,
             is_unique = EXCLUDED.is_unique,
             is_basic_gold = EXCLUDED.is_basic_gold,
             max_copies = EXCLUDED.max_copies,
             image_url = EXCLUDED.image_url,
             raw_json = EXCLUDED.raw_json,
             updated_at = NOW()`,
          [
            cardId,
            rawCard.edid,
            rawCard.slug,
            formattedName,
            normalizedName,
            editionId,
            typeId,
            raceId,
            rarityId,
            cost,
            damage,
            ability,
            flavour,
            keywordsMask,
            classification.isUnique,
            classification.isBasicGold,
            classification.maxCopies,
            imageUrl,
            JSON.stringify(rawCard),
          ],
        );

        syncedInEdition += 1;
      }

      await client.query("COMMIT");
      totalCardsSynced += syncedInEdition;
      summaries.push({
        slug: edition.slug,
        editionId,
        title: edition.title,
        cardsSynced: syncedInEdition,
        skippedCards,
        source,
      });
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // preservar el error original
      }
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    editions: summaries,
    totalCardsSynced,
    syncedAt: new Date().toISOString(),
  };
}
