import { pool } from "../db/pool.js";
import { PRIMER_BLOQUE_DECK_SIZE } from "../domain/cardClassifier.js";
import type { PrimerBloqueEditionSlug } from "../types/domain.js";
import { normalizeBanlistKey, type OfficialBanlistSnapshot } from "./banlistService.js";
import type { CanonicalCardRecord } from "./syncVariantUtils.js";

export interface SyncLookupEntry {
  id: number;
  slug: string;
  name: string;
}

export interface SyncEditionEntry {
  id: number;
  slug: PrimerBloqueEditionSlug;
  title: string;
  imageUrl: string;
  releaseDate: string;
}

export interface PersistSyncedCatalogParams {
  canonicalMap: Map<string, CanonicalCardRecord>;
  banlist: OfficialBanlistSnapshot;
  canonicalTypes: ReadonlyArray<SyncLookupEntry>;
  canonicalRaces: ReadonlyArray<SyncLookupEntry>;
  canonicalRarities: ReadonlyArray<SyncLookupEntry>;
  canonicalEditions: ReadonlyArray<SyncEditionEntry>;
  editionBySlug: ReadonlyMap<string, number>;
  typeBySlug: ReadonlyMap<string, number>;
  raceBySlug: ReadonlyMap<string, number>;
  rarityBySlug: ReadonlyMap<string, number>;
  skippedByEdition: ReadonlyMap<string, number>;
  primarySource: "remote" | "snapshot" | "embedded";
}

export interface PersistedSyncReport {
  editions: Array<{
    slug: string;
    editionId: number;
    title: string;
    cardsSynced: number;
    skippedCards: number;
    source: "remote" | "snapshot" | "embedded";
  }>;
  totalCardsSynced: number;
  banlist: {
    updatedAt: string;
    sourceUrl: string;
    source: OfficialBanlistSnapshot["source"];
    rulesCount: number;
  };
  syncedAt: string;
}

/**
 * Persiste atómicamente el catálogo canónico, variantes multi-arte y banlist TAR/DAR
 * en PostgreSQL, remapeando `deck_cards` sin perder mazos ni artes elegidos.
 */
export async function persistSyncedCatalogToDb(
  params: PersistSyncedCatalogParams,
): Promise<PersistedSyncReport> {
  const {
    canonicalMap,
    banlist,
    canonicalTypes,
    canonicalRaces,
    canonicalRarities,
    canonicalEditions,
    editionBySlug,
    typeBySlug,
    raceBySlug,
    rarityBySlug,
    skippedByEdition,
    primarySource,
  } = params;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const oldCardsRes = await client.query<{ id: number; name: string; edid: string }>(
      "SELECT id, name, edid FROM cards",
    );
    const canonicalByBanKey = new Map<string, number>();
    const canonicalByEdid = new Map<string, number>();
    for (const c of canonicalMap.values()) {
      canonicalByBanKey.set(c.banlistKey, c.id);
      canonicalByEdid.set(c.edid, c.id);
    }

    const remapPairs: Array<{ oldId: number; newId: number }> = [];
    for (const oldRow of oldCardsRes.rows) {
      const targetId =
        canonicalByBanKey.get(normalizeBanlistKey(oldRow.name)) ??
        canonicalByEdid.get(oldRow.edid);
      if (targetId !== undefined && targetId !== oldRow.id) {
        remapPairs.push({ oldId: oldRow.id, newId: targetId });
      }
    }

    for (const t of canonicalTypes) {
      await client.query(
        `UPDATE card_types SET slug = slug || '_legacy_' || id WHERE slug = $1 AND id != $2`,
        [t.slug, t.id],
      );
      await client.query(
        `INSERT INTO card_types (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [t.id, t.slug, t.name],
      );
    }
    for (const r of canonicalRaces) {
      await client.query(
        `UPDATE races SET slug = slug || '_legacy_' || id WHERE slug = $1 AND id != $2`,
        [r.slug, r.id],
      );
      await client.query(
        `INSERT INTO races (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [r.id, r.slug, r.name],
      );
    }
    for (const rar of canonicalRarities) {
      await client.query(
        `UPDATE rarities SET slug = slug || '_legacy_' || id WHERE slug = $1 AND id != $2`,
        [rar.slug, rar.id],
      );
      await client.query(
        `INSERT INTO rarities (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [rar.id, rar.slug, rar.name],
      );
    }

    for (const ed of canonicalEditions) {
      await client.query(
        `UPDATE editions SET slug = slug || '_legacy_' || id WHERE slug = $1 AND id != $2`,
        [ed.slug, ed.id],
      );
      await client.query(
        `INSERT INTO editions (id, slug, title, image_url, release_date, synced_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           title = EXCLUDED.title,
           image_url = EXCLUDED.image_url,
           release_date = EXCLUDED.release_date,
           synced_at = NOW()`,
        [ed.id, ed.slug, ed.title, ed.imageUrl, ed.releaseDate],
      );
    }

    const canonicalIds: number[] = [];
    const countsByEdition = new Map<string, number>();

    for (const card of canonicalMap.values()) {
      const editionId = editionBySlug.get(card.editionSlug)!;
      const typeId = typeBySlug.get(card.typeSlug)!;
      const raceId = raceBySlug.get(card.raceSlug)!;
      const rarityId = rarityBySlug.get(card.raritySlug) ?? 4;

      canonicalIds.push(card.id);
      countsByEdition.set(card.editionSlug, (countsByEdition.get(card.editionSlug) ?? 0) + 1);

      await client.query(
        `UPDATE cards SET edid = edid || '_old_' || id WHERE edition_id = $1 AND edid = $2 AND id != $3`,
        [editionId, card.edid, card.id],
      );

      await client.query(
        `INSERT INTO cards (
           id, edid, slug, name, normalized_name,
           edition_id, type_id, race_id, rarity_id,
           cost, damage, ability, flavour,
           keywords_mask, is_unique, is_basic_gold, is_rework, is_oro_inicial,
           ban_status, ban_limit, subtypes, source_tag, printings,
           max_copies, image_url, raw_json, semantics, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           $10, $11, $12, $13,
           $14, $15, $16, $17, $18,
           $19, $20, $21, $22, $23::jsonb,
           $24, $25, $26::jsonb, $27::jsonb, NOW()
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
           is_rework = EXCLUDED.is_rework,
           is_oro_inicial = EXCLUDED.is_oro_inicial,
           ban_status = EXCLUDED.ban_status,
           ban_limit = EXCLUDED.ban_limit,
           subtypes = EXCLUDED.subtypes,
           source_tag = EXCLUDED.source_tag,
           printings = EXCLUDED.printings,
           max_copies = EXCLUDED.max_copies,
           image_url = EXCLUDED.image_url,
           raw_json = EXCLUDED.raw_json,
           semantics = EXCLUDED.semantics,
           updated_at = NOW()`,
        [
          card.id,
          card.edid,
          card.slug,
          card.name,
          card.normalizedName,
          editionId,
          typeId,
          raceId,
          rarityId,
          card.cost,
          card.damage,
          card.ability,
          card.flavour,
          card.keywordsMask,
          card.isUnique,
          card.isBasicGold,
          card.isRework,
          card.isOroInicial,
          card.banStatus,
          card.banLimit,
          card.subtypes,
          card.sourceTag,
          JSON.stringify(card.printings),
          card.maxCopies,
          card.imageUrl,
          JSON.stringify(card.rawJson),
          JSON.stringify(card.semantics ?? {}),
        ],
      );

      await client.query("UPDATE card_variants SET is_default = FALSE WHERE card_id = $1", [card.id]);
      for (const variant of card.variants) {
        await client.query(
          `INSERT INTO card_variants (
             card_id, variant_key, source, printing_label, image_url,
             is_rework, cost, damage, ability, is_default, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
           ON CONFLICT (variant_key) DO UPDATE SET
             card_id = EXCLUDED.card_id,
             source = EXCLUDED.source,
             printing_label = EXCLUDED.printing_label,
             image_url = EXCLUDED.image_url,
             is_rework = EXCLUDED.is_rework,
             cost = EXCLUDED.cost,
             damage = EXCLUDED.damage,
             ability = EXCLUDED.ability,
             is_default = EXCLUDED.is_default,
             updated_at = NOW()`,
          [
            card.id,
            variant.variantKey,
            variant.source,
            variant.printingLabel,
            variant.imageUrl,
            variant.isRework,
            variant.cost,
            variant.damage,
            variant.ability,
            variant.isDefault,
          ],
        );
      }
    }

    if (remapPairs.length > 0) {
      const oldIds = remapPairs.map((p) => p.oldId);
      const newIds = remapPairs.map((p) => p.newId);
      await client.query(
        `WITH mapping AS (
           SELECT old_id, new_id FROM unnest($1::int[], $2::int[]) AS m(old_id, new_id)
         ),
         deleted AS (
           DELETE FROM deck_cards dc
           USING mapping m
           WHERE dc.card_id = m.old_id
           RETURNING dc.deck_id, m.new_id AS card_id, dc.quantity, dc.variant_id
         ),
         remapped AS (
           SELECT d.deck_id, d.card_id, SUM(d.quantity)::int AS qty, MAX(d.variant_id) AS variant_id
           FROM deleted d
           GROUP BY d.deck_id, d.card_id
         )
         INSERT INTO deck_cards (deck_id, card_id, quantity, variant_id)
         SELECT r.deck_id, r.card_id, LEAST($3::int, GREATEST(1, r.qty)), r.variant_id
         FROM remapped r
         ON CONFLICT (deck_id, card_id)
         DO UPDATE SET
           quantity = LEAST($3::int, deck_cards.quantity + EXCLUDED.quantity),
           variant_id = COALESCE(deck_cards.variant_id, EXCLUDED.variant_id)`,
        [oldIds, newIds, PRIMER_BLOQUE_DECK_SIZE],
      );
    }

    await client.query(`DELETE FROM deck_cards WHERE NOT (card_id = ANY($1::int[]))`, [canonicalIds]);
    await client.query(`DELETE FROM cards WHERE NOT (id = ANY($1::int[]))`, [canonicalIds]);

    const keepEditionIds = canonicalEditions.map((e) => e.id);
    await client.query(`DELETE FROM editions WHERE NOT (id = ANY($1::int[]))`, [keepEditionIds]);

    await client.query("DELETE FROM banlist_rules");
    for (const rule of banlist.rules) {
      await client.query(
        `INSERT INTO banlist_rules (normalized_name, card_name, edition_scope, ban_status, max_copies, source_url, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [
          rule.normalizedName,
          rule.cardName,
          rule.editionScope,
          rule.banStatus,
          rule.maxCopies,
          rule.sourceUrl,
        ],
      );
    }

    const banlistMeta = {
      updatedAt: banlist.modifiedAt,
      sourceUrl: banlist.sourceUrl,
      source: banlist.source,
      bannedCount: banlist.rules.filter((r) => r.banStatus === "banned").length,
      limited1Count: banlist.rules.filter((r) => r.banStatus === "limited-1").length,
      limited2Count: banlist.rules.filter((r) => r.banStatus === "limited-2").length,
    };

    await client.query(
      `INSERT INTO sync_metadata (key, value, updated_at)
       VALUES ('banlist_meta', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(banlistMeta)],
    );

    await client.query("COMMIT");

    return {
      editions: canonicalEditions.map((ed) => ({
        slug: ed.slug,
        editionId: ed.id,
        title: ed.title,
        cardsSynced: countsByEdition.get(ed.slug) ?? 0,
        skippedCards: skippedByEdition.get(ed.slug) ?? 0,
        source: primarySource,
      })),
      totalCardsSynced: canonicalIds.length,
      banlist: {
        updatedAt: banlist.modifiedAt,
        sourceUrl: banlist.sourceUrl,
        source: banlist.source,
        rulesCount: banlist.rules.length,
      },
      syncedAt: new Date().toISOString(),
    };
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // preservar error original
    }
    throw err;
  } finally {
    client.release();
  }
}
