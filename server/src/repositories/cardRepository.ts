import { pool } from "../db/pool.js";
import { computeCardPowerScore } from "../domain/cardPowerScore.js";
import {
  buildCardSearchOrderSql,
  buildCardSearchSql,
  type CardSearchScope,
} from "../domain/cardSearchQuery.js";
import { resolveCardSemanticsWithCache } from "../domain/cardSemanticsCache.js";
import { SEMANTICS_SCHEMA_VERSION } from "../domain/cardSemanticsParser.js";
import type {
  BanlistMetaDTO,
  BanStatus,
  CardDTO,
  CardSemantics,
  CardVariantDTO,
  DeckFormatMode,
  EditionDTO,
  FunctionalRole,
  KeywordTag,
  LookupItem,
} from "../types/domain.js";

export interface CardQueryFilters {
  q?: string;
  searchIn?: CardSearchScope;
  edition?: string;
  type?: string;
  race?: string;
  rarity?: string;
  cost?: string;
  damage?: string;
  subtype?: string;
  role?: FunctionalRole;
  keyword?: KeywordTag;
  sort?: "default" | "power_desc" | "power_asc" | "cost_asc" | "name_asc";
  banStatus?: BanStatus;
  hideBanned?: boolean;
  onlyReworks?: boolean;
  inInventory?: boolean;
  page?: number;
  pageSize?: number;
}

export interface CardsPage {
  items: CardDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface CardRow {
  id: number;
  edid: string;
  slug: string;
  name: string;
  normalized_name: string;
  edition_id: number;
  edition_slug: string;
  edition_title: string;
  type_id: number;
  type_slug: string;
  type_name: string;
  race_id: number;
  race_slug: string;
  race_name: string;
  rarity_id: number;
  rarity_slug: string;
  rarity_name: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  flavour: string;
  keywords_mask: number;
  is_unique: boolean;
  is_basic_gold: boolean;
  is_rework: boolean;
  is_oro_inicial: boolean;
  ban_status: BanStatus;
  ban_limit: number | null;
  subtypes: string;
  source_tag: string;
  printings: string[] | null;
  max_copies: number;
  image_url: string;
  power_score: number | null;
  semantics: CardSemantics | null;
}

const CARD_SELECT_SQL = `
  SELECT
    c.id,
    c.edid,
    c.slug,
    c.name,
    c.normalized_name,
    c.edition_id,
    e.slug AS edition_slug,
    e.title AS edition_title,
    c.type_id,
    t.slug AS type_slug,
    t.name AS type_name,
    c.race_id,
    r.slug AS race_slug,
    r.name AS race_name,
    c.rarity_id,
    rar.slug AS rarity_slug,
    rar.name AS rarity_name,
    c.cost,
    c.damage,
    c.ability,
    c.flavour,
    c.keywords_mask,
    c.is_unique,
    c.is_basic_gold,
    c.is_rework,
    c.is_oro_inicial,
    c.ban_status,
    c.ban_limit,
    c.subtypes,
    c.source_tag,
    c.printings,
    c.max_copies,
    c.image_url,
    c.power_score,
    c.semantics
  FROM cards c
  JOIN editions e ON e.id = c.edition_id
  JOIN card_types t ON t.id = c.type_id
  JOIN races r ON r.id = c.race_id
  JOIN rarities rar ON rar.id = c.rarity_id
`;

function resolveSemantics(row: CardRow): CardSemantics {
  if (
    row.semantics &&
    row.semantics.schemaVersion === SEMANTICS_SCHEMA_VERSION &&
    Array.isArray(row.semantics.roles) &&
    Array.isArray(row.semantics.produces) &&
    Array.isArray(row.semantics.consumes)
  ) {
    return row.semantics;
  }
  return resolveCardSemanticsWithCache({
    name: row.name,
    typeSlug: row.type_slug,
    raceSlug: row.race_slug,
    cost: row.cost,
    damage: row.damage,
    ability: row.ability,
    subtypes: row.subtypes ?? "",
    isUnique: row.is_unique,
    isBasicGold: row.is_basic_gold,
    isOroInicial: row.is_oro_inicial,
  });
}

function mapCardRow(row: CardRow): CardDTO {
  const semantics = resolveSemantics(row);
  const powerScore =
    typeof row.power_score === "number"
      ? row.power_score
      : computeCardPowerScore({
          typeSlug: row.type_slug,
          cost: row.cost,
          damage: row.damage,
          ability: row.ability,
          isUnique: row.is_unique,
          isBasicGold: row.is_basic_gold,
          isRework: row.is_rework,
          isOroInicial: row.is_oro_inicial,
          banStatus: row.ban_status,
          semantics,
        });

  return {
    id: row.id,
    edid: row.edid,
    slug: row.slug,
    name: row.name,
    normalizedName: row.normalized_name,
    editionId: row.edition_id,
    editionSlug: row.edition_slug,
    editionTitle: row.edition_title,
    typeId: row.type_id,
    typeSlug: row.type_slug,
    typeName: row.type_name,
    raceId: row.race_id,
    raceSlug: row.race_slug,
    raceName: row.race_name,
    rarityId: row.rarity_id,
    raritySlug: row.rarity_slug,
    rarityName: row.rarity_name,
    cost: row.cost,
    damage: row.damage,
    ability: row.ability,
    flavour: row.flavour,
    keywordsMask: row.keywords_mask,
    isUnique: row.is_unique,
    isBasicGold: row.is_basic_gold,
    isRework: row.is_rework,
    isOroInicial: row.is_oro_inicial,
    banStatus: row.ban_status,
    banLimit: row.ban_limit,
    subtypes: row.subtypes ?? "",
    sourceTag: row.source_tag ?? "canonical",
    printings: Array.isArray(row.printings) ? row.printings : [],
    maxCopies: row.max_copies,
    imageUrl: row.image_url,
    powerScore,
    semantics,
  };
}

export async function getCatalogMeta(): Promise<{
  editions: EditionDTO[];
  types: LookupItem[];
  races: LookupItem[];
  rarities: LookupItem[];
  subtypes: string[];
  banlistMeta: BanlistMetaDTO | null;
}> {
  // INNER JOIN con cards + HAVING COUNT > 0 garantiza que NUNCA aparezcan tipos (como Monumento)
  // ni razas ajenas que tengan 0 cartas en el catálogo cargado.
  const [editionsRes, typesRes, racesRes, raritiesRes, subtypesRes, banMetaRes] = await Promise.all([
    pool.query<{
      id: number;
      slug: string;
      title: string;
      image_url: string | null;
      release_date: string | null;
      synced_at: Date;
      card_count: string;
    }>(`
      SELECT
        e.id,
        e.slug,
        e.title,
        e.image_url,
        e.release_date,
        e.synced_at,
        COUNT(c.id)::text AS card_count
      FROM editions e
      INNER JOIN cards c ON c.edition_id = e.id
      GROUP BY e.id
      HAVING COUNT(c.id) > 0
      ORDER BY e.id ASC
    `),
    pool.query<{ id: number; slug: string; name: string; card_count: string }>(`
      SELECT t.id, t.slug, t.name, COUNT(c.id)::text AS card_count
      FROM card_types t
      INNER JOIN cards c ON c.type_id = t.id
      GROUP BY t.id
      HAVING COUNT(c.id) > 0
      ORDER BY t.id ASC
    `),
    pool.query<{ id: number; slug: string; name: string; card_count: string }>(`
      SELECT r.id, r.slug, r.name, COUNT(c.id)::text AS card_count
      FROM races r
      INNER JOIN cards c ON c.race_id = r.id
      WHERE r.slug != 'noraza'
      GROUP BY r.id
      HAVING COUNT(c.id) > 0
      ORDER BY r.name ASC
    `),
    pool.query<{ id: number; slug: string; name: string; card_count: string }>(`
      SELECT rar.id, rar.slug, rar.name, COUNT(c.id)::text AS card_count
      FROM rarities rar
      INNER JOIN cards c ON c.rarity_id = rar.id
      GROUP BY rar.id
      HAVING COUNT(c.id) > 0
      ORDER BY rar.id ASC
    `),
    pool.query<{ subtype: string }>(`
      SELECT DISTINCT TRIM(st) AS subtype
      FROM cards, unnest(string_to_array(subtypes, ',')) AS st
      WHERE subtypes != '' AND TRIM(st) != ''
      ORDER BY subtype ASC
    `),
    pool.query<{ value: BanlistMetaDTO }>(`
      SELECT value FROM sync_metadata WHERE key = 'banlist_meta'
    `),
  ]);

  return {
    editions: editionsRes.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      imageUrl: row.image_url,
      releaseDate: row.release_date,
      syncedAt: row.synced_at.toISOString(),
      cardCount: Number.parseInt(row.card_count, 10),
    })),
    types: typesRes.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      cardCount: Number.parseInt(row.card_count, 10),
    })),
    races: racesRes.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      cardCount: Number.parseInt(row.card_count, 10),
    })),
    rarities: raritiesRes.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      cardCount: Number.parseInt(row.card_count, 10),
    })),
    subtypes: subtypesRes.rows.map((r) => r.subtype),
    banlistMeta: banMetaRes.rows[0]?.value ?? null,
  };
}

export async function queryCards(filters: CardQueryFilters): Promise<CardsPage> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const pushParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  const rawSearchQ = filters.q?.trim() ?? "";

  if (rawSearchQ.length > 0) {
    const whereSql = buildCardSearchSql({
      q: rawSearchQ,
      searchIn: filters.searchIn,
      pushParam,
    });
    if (whereSql) {
      conditions.push(whereSql);
    }
  }

  if (filters.edition) {
    const p = pushParam(filters.edition);
    conditions.push(`e.slug = ${p}`);
  }

  if (filters.type) {
    const p = pushParam(filters.type);
    conditions.push(`t.slug = ${p}`);
  }

  if (filters.race) {
    const p = pushParam(filters.race);
    conditions.push(`r.slug = ${p}`);
  }

  if (filters.rarity) {
    const p = pushParam(filters.rarity);
    conditions.push(`rar.slug = ${p}`);
  }

  if (filters.subtype) {
    const p = pushParam(filters.subtype.trim().toLowerCase());
    conditions.push(`c.subtypes_arr @> ARRAY[${p}]::text[]`);
  }

  if (filters.role) {
    const p = pushParam(filters.role);
    conditions.push(`c.semantics->'roles' ? ${p}`);
  }

  if (filters.keyword) {
    const p = pushParam(filters.keyword);
    conditions.push(`c.semantics->'keywords' ? ${p}`);
  }

  if (filters.banStatus) {
    const p = pushParam(filters.banStatus);
    conditions.push(`c.ban_status = ${p}`);
  }

  if (filters.hideBanned) {
    conditions.push(`c.ban_status != 'banned'`);
  }

  if (filters.onlyReworks) {
    conditions.push(`c.is_rework = TRUE`);
  }

  if (filters.inInventory) {
    conditions.push(
      `EXISTS (SELECT 1 FROM inventory_items ii WHERE ii.card_id = c.id AND ii.owned_qty > 0)`,
    );
  }

  if (filters.cost !== undefined && filters.cost !== "") {
    if (filters.cost === "6+") {
      conditions.push("c.cost >= 6");
    } else {
      const parsedCost = Number.parseInt(filters.cost, 10);
      if (!Number.isNaN(parsedCost)) {
        const p = pushParam(parsedCost);
        conditions.push(`c.cost = ${p}`);
      }
    }
  }

  if (filters.damage !== undefined && filters.damage !== "") {
    if (filters.damage === "6+") {
      conditions.push("c.damage >= 6");
    } else {
      const parsedDamage = Number.parseInt(filters.damage, 10);
      if (!Number.isNaN(parsedDamage)) {
        const p = pushParam(parsedDamage);
        conditions.push(`c.damage = ${p}`);
      }
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const offset = (page - 1) * pageSize;

  const countSql = `
    SELECT COUNT(*)::text AS total
    FROM cards c
    JOIN editions e ON e.id = c.edition_id
    JOIN card_types t ON t.id = c.type_id
    JOIN races r ON r.id = c.race_id
    JOIN rarities rar ON rar.id = c.rarity_id
    ${whereClause}
  `;

  const countRes = await pool.query<{ total: string }>(countSql, params);
  const total = Number.parseInt(countRes.rows[0]?.total ?? "0", 10);

  const relevanceOrder = rawSearchQ
    ? buildCardSearchOrderSql({
        q: rawSearchQ,
        searchIn: filters.searchIn,
        pushParam,
      })
    : "";

  const limitParam = pushParam(pageSize);
  const offsetParam = pushParam(offset);

  const sortOrder =
    filters.sort === "power_desc"
      ? `c.power_score DESC, c.type_id ASC, COALESCE(c.cost, -1) ASC, c.name ASC`
      : filters.sort === "power_asc"
        ? `c.power_score ASC, c.type_id ASC, COALESCE(c.cost, -1) ASC, c.name ASC`
        : filters.sort === "cost_asc"
          ? `COALESCE(c.cost, -1) ASC, c.power_score DESC, c.name ASC`
          : filters.sort === "name_asc"
            ? `c.name ASC`
            : `CASE WHEN c.ban_status = 'banned' THEN 1 ELSE 0 END ASC, c.type_id ASC, COALESCE(c.cost, -1) ASC, c.name ASC`;

  const listSql = `
    ${CARD_SELECT_SQL}
    ${whereClause}
    ORDER BY
      ${relevanceOrder}
      ${sortOrder}
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `;

  const listRes = await pool.query<CardRow>(listSql, params);

  return {
    items: listRes.rows.map(mapCardRow),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

interface CardVariantRow {
  id: number;
  card_id: number;
  variant_key: string;
  source: string;
  printing_label: string;
  image_url: string;
  is_rework: boolean;
  cost: number | null;
  damage: number | null;
  ability: string;
  is_default: boolean;
}

function mapCardVariantRow(row: CardVariantRow): CardVariantDTO {
  return {
    id: row.id,
    cardId: row.card_id,
    variantKey: row.variant_key,
    source: row.source,
    printingLabel: row.printing_label,
    imageUrl: row.image_url,
    isRework: row.is_rework,
    cost: row.cost,
    damage: row.damage,
    ability: row.ability,
    isDefault: row.is_default,
  };
}

export async function getVariantsByCardId(cardId: number): Promise<CardVariantDTO[]> {
  const res = await pool.query<CardVariantRow>(
    `SELECT id, card_id, variant_key, source, printing_label, image_url,
            is_rework, cost, damage, ability, is_default
     FROM card_variants
     WHERE card_id = $1 AND is_visual_duplicate = FALSE
     ORDER BY is_default DESC, is_rework DESC, id ASC`,
    [cardId],
  );
  return res.rows.map(mapCardVariantRow);
}

export async function getVariantsByIds(ids: number[]): Promise<Map<number, CardVariantDTO>> {
  if (ids.length === 0) return new Map();
  const uniqueIds = [...new Set(ids)];
  const res = await pool.query<CardVariantRow>(
    `SELECT id, card_id, variant_key, source, printing_label, image_url,
            is_rework, cost, damage, ability, is_default
     FROM card_variants
     WHERE id = ANY($1::int[])`,
    [uniqueIds],
  );
  const variants = new Map<number, CardVariantDTO>();
  for (const row of res.rows) {
    variants.set(row.id, mapCardVariantRow(row));
  }
  return variants;
}

export async function getCardsByIds(ids: number[]): Promise<Map<number, CardDTO>> {
  if (ids.length === 0) return new Map();
  const res = await pool.query<CardRow>(
    `${CARD_SELECT_SQL} WHERE c.id = ANY($1::int[])`,
    [ids],
  );
  const map = new Map<number, CardDTO>();
  for (const row of res.rows) {
    map.set(row.id, mapCardRow(row));
  }
  return map;
}

export async function findCardsByNormalizedNames(
  normalizedNames: string[],
): Promise<Map<string, CardDTO[]>> {
  const uniqueNames = [...new Set(normalizedNames)];
  const map = new Map<string, CardDTO[]>();
  if (uniqueNames.length === 0) return map;

  const res = await pool.query<CardRow>(
    `${CARD_SELECT_SQL}
     WHERE c.normalized_name = ANY($1::text[])
     ORDER BY e.id ASC, c.id ASC`,
    [uniqueNames],
  );

  for (const row of res.rows) {
    const card = mapCardRow(row);
    const list = map.get(card.normalizedName);
    if (list) {
      list.push(card);
    } else {
      map.set(card.normalizedName, [card]);
    }
  }
  return map;
}

/**
 * Obtiene el pool legal de cartas candidatas del catálogo para recomendaciones del analizador,
 * respetando formato (Racial Edición / Racial Libre / Libre), raza, edición y banlist TAR/DAR.
 */
export async function getCandidateCardsForRecommendations(options: {
  format: DeckFormatMode;
  raceSlug: string | null;
  editionSlug: string | null;
}): Promise<CardDTO[]> {
  const conditions: string[] = ["c.is_basic_gold = FALSE"];
  const params: unknown[] = [];
  const pushParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  if (options.format === "racial-edicion" || options.format === "racial-libre") {
    conditions.push("c.ban_status != 'banned'");
    conditions.push("c.max_copies > 0");
  }

  if (options.format === "racial-edicion") {
    if (options.raceSlug && options.editionSlug) {
      const pRace = pushParam(options.raceSlug);
      const pEd = pushParam(options.editionSlug);
      conditions.push(
        `((t.slug = 'aliado' AND r.slug = ${pRace}) OR (t.slug != 'aliado' AND e.slug = ${pEd}))`,
      );
    } else {
      conditions.push("(t.slug != 'aliado' OR r.slug != 'noraza')");
      if (options.editionSlug) {
        const pEd = pushParam(options.editionSlug);
        conditions.push(`e.slug = ${pEd}`);
      }
    }
  } else if (options.format === "racial-libre") {
    if (options.raceSlug) {
      const pRace = pushParam(options.raceSlug);
      conditions.push(`(t.slug != 'aliado' OR r.slug = ${pRace})`);
    } else {
      conditions.push("(t.slug != 'aliado' OR r.slug != 'noraza')");
    }
  }
  // En formato "libre" se incluyen todas las ediciones y razas legales sin restricción de bloque

  const sql = `
    ${CARD_SELECT_SQL}
    WHERE ${conditions.join(" AND ")}
    ORDER BY c.type_id ASC, COALESCE(c.cost, 0) ASC, c.name ASC
  `;
  const res = await pool.query<CardRow>(sql, params);
  return res.rows.map(mapCardRow);
}

export async function getEditionCardsByCardId(cardId: number): Promise<CardDTO[]> {
  const targetRes = await pool.query<{ edition_id: number }>(
    `SELECT edition_id FROM cards WHERE id = $1`,
    [cardId],
  );
  const editionId = targetRes.rows[0]?.edition_id;
  if (!editionId) return [];

  const res = await pool.query<CardRow>(
    `
    ${CARD_SELECT_SQL}
    WHERE c.edition_id = $1
    `,
    [editionId],
  );
  return res.rows.map(mapCardRow);
}
