import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { env } from "../config/env.js";
import { KIT_RACIAL_2026_CARDS } from "../data/kitRacial2026.js";
import { pool } from "../db/pool.js";
import {
  classifyPrimerBloqueCard,
  cleanText,
  DEFAULT_MAX_COPIES,
  formatCardName,
  KEYWORD_MERCENARIO_FLAG,
  normalizeCardName,
  parseNullableInt,
  PRIMER_BLOQUE_DECK_SIZE,
  UNIQUE_MAX_COPIES,
  UNLIMITED_MAX_COPIES,
} from "../domain/cardClassifier.js";
import type { BanStatus } from "../types/domain.js";
import {
  fetchOfficialEspadaSagradaBanlist,
  normalizeBanlistKey,
  type OfficialBanlistSnapshot,
} from "./banlistService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOTS_DIR = path.resolve(__dirname, "../../data/snapshots");

export const REIKO_CARDS_JS_URL = "https://reikodeckbuilder.netlify.app/cards.js";
export const LPB4_EDITION_SLUG = "lpb_4.0";
const MAX_REMOTE_PAYLOAD_BYTES = 5 * 1024 * 1024;

// Usar ID oficial de LPB 4.0 (126) para compatibilidad con bases previas sincronizadas desde api.myl.cl
const CANONICAL_EDITIONS = [
  {
    id: 19,
    slug: "espada-sagrada",
    title: "Espada Sagrada (Bloque & Reworks)",
    imageUrl: "https://api.myl.cl/static/espada_sagrada.png",
    releaseDate: "2003-02-01",
  },
  {
    id: 126,
    slug: "lpb_4.0",
    title: "Leyendas PB 4.0 / Kit Batalla Draco",
    imageUrl: null,
    releaseDate: "2025-10-01",
  },
  {
    id: 450,
    slug: "crpb-2026",
    title: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: null,
    releaseDate: "2026-11-12",
  },
] as const;

const CANONICAL_TYPES = [
  { id: 1, slug: "aliado", name: "Aliado" },
  { id: 2, slug: "talisman", name: "Talismán" },
  { id: 3, slug: "arma", name: "Arma" },
  { id: 4, slug: "totem", name: "Tótem" },
  { id: 5, slug: "oro", name: "Oro" },
] as const;

const CANONICAL_RACES = [
  { id: 0, slug: "noraza", name: "Sin Raza" },
  { id: 1, slug: "caballero", name: "Caballero" },
  { id: 6, slug: "faerie", name: "Faerie" },
  { id: 11, slug: "dragon", name: "Dragón" },
] as const;

const CANONICAL_RARITIES = [
  { id: 0, slug: "promo", name: "Promocional" },
  { id: 1, slug: "legendaria", name: "Legendaria" },
  { id: 2, slug: "ultra-real", name: "Ultra Real" },
  { id: 3, slug: "mega-real", name: "Mega Real" },
  { id: 4, slug: "real", name: "Real" },
  { id: 5, slug: "cortesano", name: "Cortesano" },
  { id: 6, slug: "vasallo", name: "Vasallo" },
  { id: 7, slug: "oro", name: "Oro" },
] as const;

const TYPE_BY_SLUG = new Map<string, number>(CANONICAL_TYPES.map((t) => [t.slug, t.id]));
const RACE_BY_SLUG = new Map<string, number>(CANONICAL_RACES.map((r) => [r.slug, r.id]));
const RARITY_BY_SLUG = new Map<string, number>(CANONICAL_RARITIES.map((r) => [r.slug, r.id]));
const EDITION_BY_SLUG = new Map<string, number>(CANONICAL_EDITIONS.map((e) => [e.slug, e.id]));

const reikoCardSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  type: z.string().min(1),
  cost: z.number().nullable().optional(),
  power: z.number().nullable().optional(),
  race: z.string().nullable().optional(),
  isCosmetic: z.boolean().optional(),
  isRework: z.boolean().optional(),
  isUnique: z.boolean().optional(),
  edition: z.string().min(1),
  banListRE: z.number().optional(),
  isOroIni: z.boolean().optional(),
  image: z.string().url(),
  description: z.string().nullable().optional(),
});

const rawLpbCardSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  edid: z.union([z.string(), z.number()]).transform(String),
  slug: z.string().optional().default(""),
  name: z.string().min(1),
  rarity: z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? "4" : String(v))),
  race: z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? null : String(v))),
  type: z.union([z.string(), z.number()]).transform(String),
  keywords: z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? undefined : String(v))),
  cost: z.union([z.string(), z.number()]).nullable().optional(),
  damage: z.union([z.string(), z.number()]).nullable().optional(),
  ability: z.string().nullable().optional(),
  flavour: z.string().nullable().optional(),
  ed_edid: z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? undefined : String(v))),
  ed_slug: z.string().nullable().optional(),
});

type ReikoCard = z.infer<typeof reikoCardSchema>;
type RawLpbCard = z.infer<typeof rawLpbCardSchema>;

interface CanonicalCardRecord {
  id: number;
  edid: string;
  slug: string;
  name: string;
  normalizedName: string;
  banlistKey: string;
  editionSlug: "espada-sagrada" | "lpb_4.0" | "crpb-2026";
  typeSlug: "aliado" | "talisman" | "arma" | "totem" | "oro";
  raceSlug: "noraza" | "caballero" | "dragon" | "faerie";
  raritySlug: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  flavour: string;
  keywordsMask: number;
  isUnique: boolean;
  isBasicGold: boolean;
  isRework: boolean;
  isOroInicial: boolean;
  specialMaxCopies?: number;
  banStatus: BanStatus;
  banLimit: number | null;
  maxCopies: number;
  subtypes: string;
  sourceTag: string;
  printings: string[];
  imageUrl: string;
  rawJson: Record<string, unknown>;
}

export interface EditionSyncSummary {
  slug: string;
  editionId: number;
  title: string;
  cardsSynced: number;
  skippedCards: number;
  source: "remote" | "snapshot" | "embedded";
}

export interface SyncReport {
  editions: EditionSyncSummary[];
  totalCardsSynced: number;
  banlist: {
    updatedAt: string;
    sourceUrl: string;
    source: OfficialBanlistSnapshot["source"];
    rulesCount: number;
  };
  syncedAt: string;
}

// Mutex en proceso para serializar POST /api/sync concurrentes
let activeSyncPromise: Promise<SyncReport> | null = null;

function stableCardIdFromKey(key: string): number {
  const hash = crypto.createHash("sha256").update(key).digest();
  // Entero positivo en [100_000, 998_999_999]
  const num = hash.readUInt32BE(0) % 899_000_000;
  return 100_000 + num;
}

function slugify(input: string): string {
  return normalizeCardName(input)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function mapTypeSlug(raw: string): "aliado" | "talisman" | "arma" | "totem" | "oro" | null {
  const norm = normalizeCardName(raw);
  if (norm === "aliado") return "aliado";
  if (norm === "talisman") return "talisman";
  if (norm === "arma") return "arma";
  if (norm === "totem") return "totem";
  if (norm === "oro") return "oro";
  return null;
}

function mapRaceSlug(raw: string | null | undefined): "noraza" | "caballero" | "dragon" | "faerie" | null {
  if (!raw) return "noraza";
  const norm = normalizeCardName(raw);
  if (!norm || norm === "sin raza" || norm === "noraza") return "noraza";
  if (norm === "caballero") return "caballero";
  if (norm === "dragon") return "dragon";
  if (norm === "faerie") return "faerie";
  return null;
}

function detectDracoSubtype(name: string, ability: string): string {
  const normName = normalizeCardName(name);
  const normAb = normalizeCardName(ability);
  if (/\bdraco\b/.test(normName)) return "Draco";
  if (/\baliados?\s+draco\b/.test(normAb)) return "Draco";
  return "";
}

function isPlaceholderAbility(ability: string): boolean {
  const clean = cleanText(ability);
  if (!clean) return true;
  if (/recordar\s+errata/i.test(clean)) return true;
  if (/^(pendiente|sin texto|todo)$/i.test(clean)) return true;
  return false;
}

/**
 * Parser estático seguro para `cards.js` (CERO `eval` y CERO `node:vm`).
 * Extrae el literal de arreglo `const CARDS = [ ... ]`, convierte claves JS sin comillas
 * y comas finales a JSON estricto respetando strings escapados, y parsea con `JSON.parse`.
 */
export function parseReikoCardsJsStatic(jsSource: string): unknown[] {
  const declMatch = /\bCARDS\s*=\s*\[/.exec(jsSource);
  if (!declMatch) {
    throw new Error("No se encontró la declaración del arreglo CARDS en cards.js");
  }

  const startIdx = declMatch.index + declMatch[0].length - 1;
  let depth = 0;
  let inString: '"' | "'" | null = null;
  let escaped = false;
  let endIdx = -1;

  for (let i = startIdx; i < jsSource.length; i++) {
    const ch = jsSource[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }

    // Saltar comentarios de línea fuera de strings
    if (ch === "/" && jsSource[i + 1] === "/") {
      while (i < jsSource.length && jsSource[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && jsSource[i + 1] === "*") {
      i += 2;
      while (i < jsSource.length - 1 && !(jsSource[i] === "*" && jsSource[i + 1] === "/")) i++;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
    } else if (ch === "[") {
      depth++;
    } else if (ch === "]") {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx === -1) {
    throw new Error("Arreglo CARDS mal cerrado en cards.js");
  }

  const arrayLiteral = jsSource.slice(startIdx, endIdx + 1);

  // Transformar el literal JS a JSON estricto carácter a carácter (nunca toca contenido dentro de strings)
  let out = "";
  inString = null;
  escaped = false;

  for (let i = 0; i < arrayLiteral.length; i++) {
    const ch = arrayLiteral[i]!;

    if (inString) {
      if (escaped) {
        if (inString === "'" && ch === "'") {
          out += "'";
        } else {
          out += "\\" + ch;
        }
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === inString) {
        out += '"';
        inString = null;
      } else if (ch === '"' && inString === "'") {
        out += '\\"';
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        out += ch;
      }
      continue;
    }

    if (ch === "/" && arrayLiteral[i + 1] === "/") {
      while (i < arrayLiteral.length && arrayLiteral[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && arrayLiteral[i + 1] === "*") {
      i += 2;
      while (i < arrayLiteral.length - 1 && !(arrayLiteral[i] === "*" && arrayLiteral[i + 1] === "/")) i++;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
      out += '"';
      continue;
    }

    // Identificador usado como clave de propiedad JS: `{ key:` o `, key:`
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < arrayLiteral.length && /[A-Za-z0-9_$]/.test(arrayLiteral[j]!)) j++;
      const ident = arrayLiteral.slice(i, j);
      let k = j;
      while (k < arrayLiteral.length && /\s/.test(arrayLiteral[k]!)) k++;
      if (arrayLiteral[k] === ":") {
        out += `"${ident}"`;
        i = j - 1;
        continue;
      }
      // Literales JSON válidos (true, false, null) o undefined -> null
      out += ident === "undefined" ? "null" : ident;
      i = j - 1;
      continue;
    }

    // Eliminar trailing commas antes de } o ]
    if (ch === ",") {
      let k = i + 1;
      while (k < arrayLiteral.length && /\s/.test(arrayLiteral[k]!)) k++;
      if (arrayLiteral[k] === "}" || arrayLiteral[k] === "]") {
        continue;
      }
    }

    out += ch;
  }

  const parsed: unknown = JSON.parse(out);
  if (!Array.isArray(parsed)) {
    throw new Error("El resultado de cards.js no es un arreglo");
  }
  return parsed;
}

async function fetchTextBounded(url: string, timeoutMs: number): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": "myl-deckbuilder-sync/2.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} al consultar ${url}`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > MAX_REMOTE_PAYLOAD_BYTES) {
    throw new Error(`Respuesta demasiado grande (${contentLength} bytes) desde ${url}`);
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_REMOTE_PAYLOAD_BYTES) {
    throw new Error(`Payload excede el límite máximo de ${MAX_REMOTE_PAYLOAD_BYTES} bytes`);
  }
  return text;
}

async function writeSnapshotAtomic(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, filePath);
}

async function loadReikoEspadaSagradaCards(options?: {
  preferSnapshot?: boolean;
}): Promise<{ cards: ReikoCard[]; skipped: number; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, "reiko-espada-sagrada.json");

  const readSnap = async (): Promise<{ cards: ReikoCard[]; skipped: number; source: "snapshot" } | null> => {
    try {
      const parsed = z.array(reikoCardSchema).parse(JSON.parse(await fs.readFile(snapshotPath, "utf8")));
      return { cards: parsed, skipped: 0, source: "snapshot" };
    } catch {
      return null;
    }
  };

  if (options?.preferSnapshot) {
    const snap = await readSnap();
    if (snap) return snap;
  }

  try {
    const jsSource = await fetchTextBounded(REIKO_CARDS_JS_URL, 25_000);
    const rawList = parseReikoCardsJsStatic(jsSource);

    const espadaCards: ReikoCard[] = [];
    let skipped = 0;
    for (const item of rawList) {
      const res = reikoCardSchema.safeParse(item);
      if (!res.success) {
        skipped += 1;
        continue;
      }
      if (res.data.edition !== "Espada Sagrada") continue;
      if (res.data.isCosmetic) continue;
      espadaCards.push(res.data);
    }

    await writeSnapshotAtomic(snapshotPath, espadaCards);
    return { cards: espadaCards, skipped, source: "remote" };
  } catch (err) {
    const fallback = await readSnap();
    if (fallback) {
      console.warn("Fallo descarga remota Reiko PBX; usando snapshot local:", err);
      return fallback;
    }
    throw err;
  }
}

async function loadLpb4Cards(options?: {
  preferSnapshot?: boolean;
}): Promise<{ cards: RawLpbCard[]; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, "lpb_4.0.json");
  const lpbPayloadSchema = z.object({
    status: z.string().optional(),
    cards: z.array(rawLpbCardSchema),
  });

  const readSnap = async (): Promise<{ cards: RawLpbCard[]; source: "snapshot" } | null> => {
    try {
      const parsed = lpbPayloadSchema.parse(JSON.parse(await fs.readFile(snapshotPath, "utf8")));
      return { cards: parsed.cards, source: "snapshot" };
    } catch {
      return null;
    }
  };

  if (options?.preferSnapshot) {
    const snap = await readSnap();
    if (snap) return snap;
  }

  try {
    const url = `${env.mylApiBaseUrl}/cards/edition/${encodeURIComponent(LPB4_EDITION_SLUG)}`;
    const text = await fetchTextBounded(url, 20_000);
    const raw: unknown = JSON.parse(text);
    const payload = lpbPayloadSchema.parse(raw);
    if (payload.status && payload.status !== "OK") {
      throw new Error(`Respuesta inválida para ${LPB4_EDITION_SLUG}: ${payload.status}`);
    }
    await writeSnapshotAtomic(snapshotPath, payload);
    return { cards: payload.cards, source: "remote" };
  } catch (err) {
    const fallback = await readSnap();
    if (fallback) {
      console.warn("Fallo descarga remota LPB 4.0; usando snapshot local:", err);
      return fallback;
    }
    throw err;
  }
}

function computeFinalCardLimits(
  record: CanonicalCardRecord,
  banMap: Map<string, { banStatus: BanStatus; maxCopies: number }>,
): void {
  const rule = banMap.get(record.banlistKey);
  if (rule) {
    record.banStatus = rule.banStatus;
    if (rule.banStatus === "banned") {
      record.banLimit = 0;
      record.maxCopies = 0;
    } else if (rule.banStatus === "special-6") {
      record.banLimit = rule.maxCopies;
      record.maxCopies = rule.maxCopies;
    } else {
      const capped = record.isUnique ? Math.min(UNIQUE_MAX_COPIES, rule.maxCopies) : rule.maxCopies;
      record.banLimit = capped;
      record.maxCopies = capped;
    }
    return;
  }

  record.banStatus = "legal";
  record.banLimit = null;
  const isMercenary = (record.keywordsMask & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG;
  if (record.specialMaxCopies !== undefined) {
    record.maxCopies = record.specialMaxCopies;
  } else if (record.isBasicGold || isMercenary) {
    record.maxCopies = UNLIMITED_MAX_COPIES;
  } else if (record.isUnique) {
    record.maxCopies = UNIQUE_MAX_COPIES;
  } else {
    record.maxCopies = DEFAULT_MAX_COPIES;
  }
}

function resolveUniqueIds(records: Iterable<CanonicalCardRecord>): void {
  const usedIds = new Set<number>();
  for (const card of records) {
    let candidate = card.id;
    while (usedIds.has(candidate)) {
      candidate += 1;
    }
    card.id = candidate;
    usedIds.add(candidate);
  }
}

async function runSyncEspadaSagradaCatalog(options?: {
  preferSnapshot?: boolean;
}): Promise<SyncReport> {
  const [reikoRes, lpb4Res, banlist] = await Promise.all([
    loadReikoEspadaSagradaCards(options),
    loadLpb4Cards(options),
    fetchOfficialEspadaSagradaBanlist(options),
  ]);

  const canonicalMap = new Map<string, CanonicalCardRecord>();
  let reikoSkipped = reikoRes.skipped;

  // 1. Base canónica deduplicada de Espada Sagrada (con textos actualizados/reworks como Draco Conjurador)
  for (const rc of reikoRes.cards) {
    const typeSlug = mapTypeSlug(rc.type);
    const raceSlug = mapRaceSlug(rc.race);
    if (!typeSlug || !raceSlug) {
      reikoSkipped += 1;
      continue;
    }

    const ability = cleanText(rc.description);
    const isGold = typeSlug === "oro";
    // Solo un Oro SIN habilidad es Oro Básico ilimitado (evita falsos positivos con Oros con habilidad)
    const isBasicGold = isGold && ability.length === 0;
    const isUnique =
      !isBasicGold &&
      (Boolean(rc.isUnique) ||
        /(?:^|[.\n;!])\s*(?:carta\s+)?[uú]nica(?:\.|\s|$)/i.test(ability));

    const name = formatCardName(rc.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);
    const subtypes = detectDracoSubtype(name, ability);

    const prev = canonicalMap.get(banlistKey);
    // Si hubiera duplicado en Reiko, priorizar el rework sobre la versión vieja
    if (prev && prev.isRework && !rc.isRework) {
      continue;
    }

    canonicalMap.set(banlistKey, {
      id: stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: rc.id,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug: "espada-sagrada",
      typeSlug,
      raceSlug,
      raritySlug: isBasicGold ? "oro" : "real",
      cost: isGold ? null : (rc.cost ?? null),
      damage: typeSlug === "aliado" ? (rc.power ?? null) : null,
      ability,
      flavour: "",
      keywordsMask: isUnique ? 1 : 0,
      isUnique,
      isBasicGold,
      isRework: Boolean(rc.isRework),
      isOroInicial: Boolean(rc.isOroIni),
      banStatus: "legal",
      banLimit: null,
      maxCopies: DEFAULT_MAX_COPIES,
      subtypes,
      sourceTag: "reiko-pbx",
      printings: ["Espada Sagrada"],
      imageUrl: rc.image,
      rawJson: rc as unknown as Record<string, unknown>,
    });
  }

  // 2. Suplemento oficial Leyendas PB 4.0 / Kit de Batalla Draco (solo cartas de las 3 razas ES o reimpresiones ES)
  const ES_LPB_RACE_MAP: Record<string, "caballero" | "faerie" | "dragon"> = {
    "1": "caballero",
    "6": "faerie",
    "11": "dragon",
  };
  const LPB_TYPE_MAP: Record<string, "aliado" | "talisman" | "arma" | "totem" | "oro"> = {
    "1": "aliado",
    "2": "talisman",
    "3": "arma",
    "4": "totem",
    "5": "oro",
  };
  const LPB_RARITY_BY_ID: Record<string, string> = {
    "0": "promo",
    "1": "legendaria",
    "2": "ultra-real",
    "3": "mega-real",
    "4": "real",
    "5": "cortesano",
    "6": "vasallo",
    "7": "oro",
  };

  let lpb4Skipped = 0;
  for (const raw of lpb4Res.cards) {
    const typeSlug = LPB_TYPE_MAP[raw.type];
    if (!typeSlug) continue;

    const name = formatCardName(raw.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);
    const existing = canonicalMap.get(banlistKey);

    const mappedRace = raw.race ? ES_LPB_RACE_MAP[raw.race] : undefined;
    const isEsAlly = typeSlug === "aliado" && Boolean(mappedRace);
    const isDracoSupport = typeSlug !== "aliado" && /\bdraco\b/i.test(`${raw.name} ${raw.ability ?? ""}`);

    if (!existing && !isEsAlly && !isDracoSupport) {
      continue;
    }

    const ability = cleanText(raw.ability);
    const cost = typeSlug === "oro" ? null : parseNullableInt(raw.cost);
    const damage = typeSlug === "aliado" ? parseNullableInt(raw.damage) : null;
    const hasValidAbility = !isPlaceholderAbility(ability);
    const imageUrl = `${env.mylApiBaseUrl}/static/cards/${encodeURIComponent(raw.ed_edid || "126")}/${encodeURIComponent(raw.edid)}.png`;

    if (existing) {
      if (!existing.printings.includes("Leyendas PB 4.0")) {
        existing.printings.push("Leyendas PB 4.0");
      }
      // Si Reiko NO tenía rework (o tenía texto vacío) y LPB 4.0 trae habilidad nueva válida, actualizamos
      if (hasValidAbility && !existing.isRework) {
        const oldKey = normalizeBanlistKey(existing.ability);
        const newKey = normalizeBanlistKey(ability);
        if (oldKey !== newKey) {
          existing.isRework = true;
          existing.ability = ability;
          if (cost !== null) existing.cost = cost;
          if (damage !== null) existing.damage = damage;
          const isUnique =
            !existing.isBasicGold &&
            /(?:^|[.\n;!])\s*(?:carta\s+)?[uú]nica(?:\.|\s|$)/i.test(ability);
          existing.isUnique = isUnique;
          existing.keywordsMask = isUnique ? existing.keywordsMask | 1 : existing.keywordsMask;
        }
      }
      existing.subtypes = existing.subtypes || detectDracoSubtype(name, existing.ability);
      continue;
    }

    if (typeSlug !== "oro" && cost === null && !hasValidAbility) {
      lpb4Skipped += 1;
      continue;
    }

    const raceSlug: "noraza" | "caballero" | "dragon" | "faerie" =
      typeSlug === "aliado" ? (mappedRace ?? "noraza") : "noraza";
    const keywordsMask = parseNullableInt(raw.keywords) ?? 0;
    const classification = classifyPrimerBloqueCard({
      typeId: TYPE_BY_SLUG.get(typeSlug) ?? 1,
      rarityId: parseNullableInt(raw.rarity) ?? 4,
      ability,
      keywordsMask,
    });
    const isBasicGold = typeSlug === "oro" && ability.length === 0;
    const isUnique =
      !isBasicGold &&
      (classification.isUnique || /(?:^|[.\n;!])\s*(?:carta\s+)?[uú]nica(?:\.|\s|$)/i.test(ability));

    canonicalMap.set(banlistKey, {
      id: stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: `LPB4-${raw.edid}`,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug: "lpb_4.0",
      typeSlug,
      raceSlug,
      raritySlug: isBasicGold ? "oro" : (LPB_RARITY_BY_ID[raw.rarity] ?? "real"),
      cost,
      damage,
      ability,
      flavour: cleanText(raw.flavour),
      keywordsMask: isUnique ? keywordsMask | 1 : keywordsMask,
      isUnique,
      isBasicGold,
      isRework: false,
      isOroInicial: false,
      banStatus: "legal",
      banLimit: null,
      maxCopies: classification.maxCopies,
      subtypes: detectDracoSubtype(name, ability),
      sourceTag: "myl-lpb4",
      printings: ["Leyendas PB 4.0 / Kit Batalla Draco"],
      imageUrl,
      rawJson: raw as unknown as Record<string, unknown>,
    });
  }

  // 3. Suplemento Oficial Noviembre 2026 — Colección Racial Dragón (CRPB26)
  for (const sup of KIT_RACIAL_2026_CARDS) {
    const name = formatCardName(sup.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);
    const existing = canonicalMap.get(banlistKey);
    const printings = existing
      ? Array.from(new Set([...existing.printings, sup.editionLabel]))
      : [sup.editionLabel];

    canonicalMap.set(banlistKey, {
      id: existing?.id ?? stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: sup.code,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug: "crpb-2026",
      typeSlug: sup.typeSlug,
      raceSlug: sup.raceSlug,
      raritySlug: sup.raritySlug,
      cost: sup.cost,
      damage: sup.damage,
      ability: cleanText(sup.ability),
      flavour: cleanText(sup.flavour),
      keywordsMask: sup.isUnique ? 1 : 0,
      isUnique: sup.isUnique,
      isBasicGold: false,
      isRework: sup.isRework,
      isOroInicial: sup.isOroInicial,
      specialMaxCopies: sup.specialMaxCopies,
      banStatus: "legal",
      banLimit: null,
      maxCopies: sup.specialMaxCopies ?? DEFAULT_MAX_COPIES,
      subtypes: sup.subtypes ?? detectDracoSubtype(name, sup.ability),
      sourceTag: "crpb-2026",
      printings,
      imageUrl: sup.imageUrl,
      rawJson: sup as unknown as Record<string, unknown>,
    });
  }

  // 4. Garantizar IDs únicos (detección explícita de colisiones) y aplicar Banlist TAR/DAR
  resolveUniqueIds(canonicalMap.values());
  const banMap = new Map<string, { banStatus: BanStatus; maxCopies: number }>();
  for (const rule of banlist.rules) {
    banMap.set(rule.normalizedName, { banStatus: rule.banStatus, maxCopies: rule.maxCopies });
  }
  for (const record of canonicalMap.values()) {
    computeFinalCardLimits(record, banMap);
  }

  // 5. Persistir atómicamente en PostgreSQL, manejando conflictos de slug/edid y remapeo de deck_cards
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Pre-cargar cartas antiguas existentes para remapear deck_cards por banlistKey (tolerante a puntuación)
    const oldCardsRes = await client.query<{ id: number; name: string }>("SELECT id, name FROM cards");
    const canonicalByBanKey = new Map<string, number>();
    for (const c of canonicalMap.values()) {
      canonicalByBanKey.set(c.banlistKey, c.id);
    }

    const remapPairs: Array<{ oldId: number; newId: number }> = [];
    for (const oldRow of oldCardsRes.rows) {
      const targetId = canonicalByBanKey.get(normalizeBanlistKey(oldRow.name));
      if (targetId !== undefined && targetId !== oldRow.id) {
        remapPairs.push({ oldId: oldRow.id, newId: targetId });
      }
    }

    for (const t of CANONICAL_TYPES) {
      await client.query(
        `INSERT INTO card_types (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [t.id, t.slug, t.name],
      );
    }
    for (const r of CANONICAL_RACES) {
      await client.query(
        `INSERT INTO races (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [r.id, r.slug, r.name],
      );
    }
    for (const rar of CANONICAL_RARITIES) {
      await client.query(
        `INSERT INTO rarities (id, slug, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, name = EXCLUDED.name`,
        [rar.id, rar.slug, rar.name],
      );
    }

    // Limpiar ediciones con el mismo slug bajo un id legacy distinto antes del UPSERT
    for (const ed of CANONICAL_EDITIONS) {
      await client.query(`UPDATE editions SET slug = slug || '_legacy_' || id WHERE slug = $1 AND id != $2`, [
        ed.slug,
        ed.id,
      ]);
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
      const editionId = EDITION_BY_SLUG.get(card.editionSlug)!;
      const typeId = TYPE_BY_SLUG.get(card.typeSlug)!;
      const raceId = RACE_BY_SLUG.get(card.raceSlug)!;
      const rarityId = RARITY_BY_SLUG.get(card.raritySlug) ?? 4;

      canonicalIds.push(card.id);
      countsByEdition.set(card.editionSlug, (countsByEdition.get(card.editionSlug) ?? 0) + 1);

      // Evitar violación UNIQUE(edition_id, edid) si una fila obsoleta v1 compartía (edition_id, edid) con distinto id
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
           max_copies, image_url, raw_json, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           $10, $11, $12, $13,
           $14, $15, $16, $17, $18,
           $19, $20, $21, $22, $23::jsonb,
           $24, $25, $26::jsonb, NOW()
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
        ],
      );
    }

    // Remapear deck_cards por banlistKey (tolerante a acentos, guiones y apóstrofos)
    if (remapPairs.length > 0) {
      const oldIds = remapPairs.map((p) => p.oldId);
      const newIds = remapPairs.map((p) => p.newId);
      await client.query(
        `WITH mapping AS (
           SELECT old_id, new_id FROM unnest($1::int[], $2::int[]) AS m(old_id, new_id)
         ),
         remapped AS (
           SELECT dc.deck_id, m.new_id AS card_id, SUM(dc.quantity)::int AS qty
           FROM deck_cards dc
           JOIN mapping m ON m.old_id = dc.card_id
           GROUP BY dc.deck_id, m.new_id
         )
         INSERT INTO deck_cards (deck_id, card_id, quantity)
         SELECT deck_id, card_id, LEAST($3::int, qty) FROM remapped
         ON CONFLICT (deck_id, card_id)
         DO UPDATE SET quantity = LEAST($3::int, deck_cards.quantity + EXCLUDED.quantity)`,
        [oldIds, newIds, PRIMER_BLOQUE_DECK_SIZE],
      );
    }

    await client.query(`DELETE FROM deck_cards WHERE NOT (card_id = ANY($1::int[]))`, [canonicalIds]);
    await client.query(`DELETE FROM cards WHERE NOT (id = ANY($1::int[]))`, [canonicalIds]);

    const keepEditionIds = CANONICAL_EDITIONS.map((e) => e.id);
    await client.query(`DELETE FROM editions WHERE NOT (id = ANY($1::int[]))`, [keepEditionIds]);

    // Actualizar tabla oficial banlist_rules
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

    const editionsSummary: EditionSyncSummary[] = CANONICAL_EDITIONS.map((ed) => ({
      slug: ed.slug,
      editionId: ed.id,
      title: ed.title,
      cardsSynced: countsByEdition.get(ed.slug) ?? 0,
      skippedCards: ed.slug === "espada-sagrada" ? reikoSkipped : ed.slug === "lpb_4.0" ? lpb4Skipped : 0,
      source:
        ed.slug === "espada-sagrada"
          ? reikoRes.source
          : ed.slug === "lpb_4.0"
            ? lpb4Res.source
            : "embedded",
    }));

    return {
      editions: editionsSummary,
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

export async function syncEspadaSagradaCatalog(options?: {
  preferSnapshot?: boolean;
}): Promise<SyncReport> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }
  activeSyncPromise = runSyncEspadaSagradaCatalog(options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}
