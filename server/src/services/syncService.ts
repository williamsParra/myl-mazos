import fs from "node:fs";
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

export const ESPADA_SAGRADA_EDITION_SLUGS = [
  "espada-sagrada",
  "cruzadas",
  "espada_sagrada_aniversario",
  "relatos_espada_sagrada_aniversario",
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
  source: "remote" | "snapshot";
}

export interface SyncReport {
  editions: EditionSyncSummary[];
  totalCardsSynced: number;
  syncedAt: string;
}

async function fetchEditionPayload(
  slug: string,
  options?: { preferSnapshot?: boolean },
): Promise<{ payload: RawEditionPayload; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, `${slug}.json`);

  if (options?.preferSnapshot && fs.existsSync(snapshotPath)) {
    const raw = JSON.parse(fs.readFileSync(snapshotPath, "utf8")) as RawEditionPayload;
    return { payload: raw, source: "snapshot" };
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

  const payload = (await response.json()) as RawEditionPayload;
  if (payload.status !== "OK" || !payload.edition || !Array.isArray(payload.cards)) {
    throw new Error(`Respuesta inválida para la edición '${slug}': ${payload.status ?? "unknown"}`);
  }

  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  fs.writeFileSync(snapshotPath, JSON.stringify(payload, null, 2), "utf8");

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
    const editionId = Number.parseInt(edition.id, 10);
    const cards = payload.cards ?? [];

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      for (const t of payload.types ?? []) {
        await client.query(
          `INSERT INTO card_types (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [Number.parseInt(t.id, 10), t.slug, t.name],
        );
      }

      for (const r of payload.races ?? []) {
        await client.query(
          `INSERT INTO races (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [Number.parseInt(r.id, 10), r.slug, r.name],
        );
      }

      for (const rar of payload.rarities ?? []) {
        await client.query(
          `INSERT INTO rarities (id, slug, name)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
          [Number.parseInt(rar.id, 10), rar.slug, rar.name],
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

      for (const rawCard of cards) {
        const cardId = Number.parseInt(rawCard.id, 10);
        const typeId = parseNullableInt(rawCard.type) ?? 1;
        const raceId = parseNullableInt(rawCard.race) ?? 0;
        const rarityId = parseNullableInt(rawCard.rarity) ?? 0;
        const keywordsMask = parseNullableInt(rawCard.keywords) ?? 0;
        const ability = cleanText(rawCard.ability);
        const flavour = cleanText(rawCard.flavour);
        const formattedName = formatCardName(rawCard.name);
        const normalizedName = normalizeCardName(rawCard.name);
        const isGold = typeId === 5;
        const cost = isGold ? null : parseNullableInt(rawCard.cost);
        const damage = typeId === 1 ? parseNullableInt(rawCard.damage) : null;

        const classification = classifyPrimerBloqueCard({
          typeId,
          rarityId,
          ability,
          keywordsMask,
        });

        const imageEditionId = rawCard.ed_edid || String(editionId);
        const imageUrl = `${env.mylApiBaseUrl}/static/cards/${imageEditionId}/${rawCard.edid}.png`;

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
        source,
      });
    } catch (err) {
      await client.query("ROLLBACK");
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
