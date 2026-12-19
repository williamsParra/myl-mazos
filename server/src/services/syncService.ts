import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { env } from "../config/env.js";
import { KIT_RACIAL_2026_CARDS, type PrimerBloqueRaceSlug } from "../data/kitRacial2026.js";
import { KITS_BATALLA_AND_JO_2026_CARDS } from "../data/kitsBatallaAndJo2026.js";
import { MISSING_ABILITIES_2025_2026 } from "../data/missingAbilities2025_2026.js";
import { pool } from "../db/pool.js";
import { resolveCardSemanticsWithCache } from "../domain/cardSemanticsCache.js";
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
import type { BanStatus, PrimerBloqueEditionSlug } from "../types/domain.js";
import {
  fetchOfficialPrimerBloqueBanlist,
  normalizeBanlistKey,
  type OfficialBanlistSnapshot,
} from "./banlistService.js";
import { loadBlogAltArts } from "./blogAltArtService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOTS_DIR = path.resolve(__dirname, "../../data/snapshots");

export const REIKO_CARDS_JS_URL = "https://reikodeckbuilder.netlify.app/cards.js";
export const LPB4_EDITION_SLUG = "lpb_4.0";
export const ELMETA_API_BASE = "https://api-deck-myl.onrender.com/cartas";
export const ELMETA_IMAGE_BASE = "https://elmeta.cl/images";

// Overrides verificados visualmente para corregir rutas intercambiadas en ElMeta
const VERIFIED_IMAGE_OVERRIDES: Record<string, string> = {
  melchor: `${ELMETA_IMAGE_BASE}/lootbox-pb-2025/49.webp`,
  gaspar: `${ELMETA_IMAGE_BASE}/lootbox-pb-2025/34.webp`,
};
const MAX_REMOTE_PAYLOAD_BYTES = 8 * 1024 * 1024;

// Los 4 bloques oficiales de Primer Bloque (cada carta se asigna a su bloque principal
// para habilitar filtros limpios y validación exacta de Racial Edición TAR/DAR)
export const CANONICAL_EDITIONS = [
  {
    id: 19,
    slug: "espada-sagrada" as const,
    title: "Espada Sagrada",
    imageUrl: "https://api.myl.cl/static/espada_sagrada.png",
    releaseDate: "2003-02-01",
    elmetaParam: "edition1",
    reikoLabel: "Espada Sagrada",
  },
  {
    id: 20,
    slug: "helenica" as const,
    title: "Helénica",
    imageUrl: "https://api.myl.cl/static/helenica.png",
    releaseDate: "2003-08-01",
    elmetaParam: "edition2",
    reikoLabel: "Helénica",
  },
  {
    id: 21,
    slug: "hijos-de-daana" as const,
    title: "Hijos de Daana",
    imageUrl: "https://api.myl.cl/static/hijos_de_daana.png",
    releaseDate: "2004-02-01",
    elmetaParam: "edition3",
    reikoLabel: "Hijos de Daana",
  },
  {
    id: 22,
    slug: "dominios-de-ra" as const,
    title: "Dominios de Ra",
    imageUrl: "https://api.myl.cl/static/dominios_de_ra.png",
    releaseDate: "2004-08-01",
    elmetaParam: "edition4",
    reikoLabel: "Dominios de Ra",
  },
] as const;

const CANONICAL_TYPES = [
  { id: 1, slug: "aliado", name: "Aliado" },
  { id: 2, slug: "talisman", name: "Talismán" },
  { id: 3, slug: "arma", name: "Arma" },
  { id: 4, slug: "totem", name: "Tótem" },
  { id: 5, slug: "oro", name: "Oro" },
] as const;

// IDs alineados con api.myl.cl para las 12 razas oficiales de Primer Bloque
const CANONICAL_RACES = [
  { id: 0, slug: "noraza" as const, name: "Sin Raza", editionSlug: null },
  // Espada Sagrada
  { id: 1, slug: "caballero" as const, name: "Caballero", editionSlug: "espada-sagrada" as const },
  { id: 6, slug: "faerie" as const, name: "Faerie", editionSlug: "espada-sagrada" as const },
  { id: 11, slug: "dragon" as const, name: "Dragón", editionSlug: "espada-sagrada" as const },
  // Helénica
  { id: 12, slug: "heroe" as const, name: "Héroe", editionSlug: "helenica" as const },
  { id: 14, slug: "olimpico" as const, name: "Olímpico", editionSlug: "helenica" as const },
  { id: 15, slug: "titan" as const, name: "Titán", editionSlug: "helenica" as const },
  // Hijos de Daana
  { id: 8, slug: "sombra" as const, name: "Sombra", editionSlug: "hijos-de-daana" as const },
  { id: 17, slug: "defensor" as const, name: "Defensor", editionSlug: "hijos-de-daana" as const },
  { id: 18, slug: "desafiante" as const, name: "Desafiante", editionSlug: "hijos-de-daana" as const },
  // Dominios de Ra
  { id: 3, slug: "eterno" as const, name: "Eterno", editionSlug: "dominios-de-ra" as const },
  { id: 10, slug: "sacerdote" as const, name: "Sacerdote", editionSlug: "dominios-de-ra" as const },
  { id: 16, slug: "faraon" as const, name: "Faraón", editionSlug: "dominios-de-ra" as const },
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
const RACE_TO_EDITION = new Map<string, PrimerBloqueEditionSlug>(
  CANONICAL_RACES.filter((r) => r.editionSlug !== null).map((r) => [r.slug, r.editionSlug!]),
);
const RARITY_BY_SLUG = new Map<string, number>(CANONICAL_RARITIES.map((r) => [r.slug, r.id]));
const EDITION_BY_SLUG = new Map<string, number>(CANONICAL_EDITIONS.map((e) => [e.slug, e.id]));
const REIKO_LABEL_TO_EDITION = new Map<string, PrimerBloqueEditionSlug>(
  CANONICAL_EDITIONS.map((e) => [e.reikoLabel, e.slug]),
);

const LPB_RACE_MAP: Record<string, PrimerBloqueRaceSlug> = {
  "1": "caballero",
  "6": "faerie",
  "11": "dragon",
  "12": "heroe",
  "14": "olimpico",
  "15": "titan",
  "8": "sombra",
  "17": "defensor",
  "18": "desafiante",
  "3": "eterno",
  "10": "sacerdote",
  "16": "faraon",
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

// Soportes nuevos de LPB 4.0 con habilidad completa mapeados a su bloque oficial PB
const LPB4_SUPPORT_EDITION_BY_KEY: Record<string, PrimerBloqueEditionSlug> = {
  // Espada Sagrada
  "aura bendita": "espada-sagrada",
  "espada encantada": "espada-sagrada",
  "milano negro": "espada-sagrada",
  sarras: "espada-sagrada",
  // Helénica
  "dones de gea": "helenica",
  "casco espartano": "helenica",
  "cuerno de la bestia": "helenica",
  "energia siniestra": "helenica",
  "toque de midas": "helenica",
  "paso de las termopilas": "helenica",
  // Hijos de Daana
  "danza sidhe": "hijos-de-daana",
  "cegar el mal": "hijos-de-daana",
  "broche de tara": "hijos-de-daana",
  orna: "hijos-de-daana",
  "piedras de carnac": "hijos-de-daana",
  // Dominios de Ra
  sheut: "dominios-de-ra",
  "purificar esencias": "dominios-de-ra",
  "hacha solar": "dominios-de-ra",
  "ave bennu": "dominios-de-ra",
  ba: "dominios-de-ra",
  aaru: "dominios-de-ra",
};

// Kits modernos 2024–2026 de ElMeta cuyas cartas nuevas complementan Reiko + LPB4
const ELMETA_MODERN_KITS = new Set([
  "toolkit-pb-2026",
  "campana_toolkit",
  "lootbox2025",
  "lootbox-pb-2025",
  "lootbox-pb-2026",
  "lootbox-pb-2027",
  "lootbox-pb-2028",
  "lootbox-pb-2029",
  "lootbox-pb-2024",
  "colmillos_avalon",
  "colmillos_inframundo",
  "kit-de-batalla-de-ra",
  "toolkit-pb-2025",
  "25 aniversario",
]);

const ELMETA_EDITION_CODE_MAP: Record<string, PrimerBloqueEditionSlug> = {
  es: "espada-sagrada",
  he: "helenica",
  hd: "hijos-de-daana",
  ra: "dominios-de-ra",
};

const ELMETA_KIT_LABELS: Record<string, string> = {
  "toolkit-pb-2026": "Toolkit Primer Bloque 2026",
  campana_toolkit: "Campaña Toolkit PB 2026",
  lootbox2025: "Lootbox Primer Bloque 2025",
  "lootbox-pb-2025": "Lootbox Primer Bloque 2025",
  "lootbox-pb-2026": "Lootbox Primer Bloque 2026",
  "lootbox-pb-2027": "Lootbox Primer Bloque 2025/2026",
  "lootbox-pb-2028": "Lootbox Primer Bloque 2025/2026",
  "lootbox-pb-2029": "Lootbox Primer Bloque 2025/2026",
  "lootbox-pb-2024": "Lootbox Primer Bloque 2024",
  colmillos_avalon: "Colmillos de Avalón",
  colmillos_inframundo: "Colmillos del Inframundo",
  "kit-de-batalla-de-ra": "Kit de Batalla de Ra",
  "toolkit-pb-2025": "Toolkit Primer Bloque 2025",
  "25 aniversario": "25 Aniversario PB",
  "leyendas_pb_3.0": "Leyendas PB 3.0",
};

const STRICT_COSMETIC_SUFFIX_REGEX = /\s+(?:bob|foil|ur|leg|toolkit)$/i;
const CONDITIONAL_COSMETIC_SUFFIX_REGEX = /\s+(?:legendaria|secreto|secreta|rojo|roja)$/i;
const UNIQUE_CLAUSE_REGEX = /(?:^|[.\n;!])\s*(?:carta\s+)?[uú]nica(?:\.|;|\n|$)/i;
const MIN_REIKO_PB_CARDS = 1200;
const MIN_LPB4_CARDS = 200;
const MIN_CANONICAL_PB_CARDS = 1400;

const httpUrlSchema = z
  .string()
  .url()
  .refine((u) => {
    try {
      const p = new URL(u).protocol;
      return p === "https:" || p === "http:";
    } catch {
      return false;
    }
  }, "URL debe usar protocolo http o https");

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
  image: httpUrlSchema,
  description: z.string().nullable().optional(),
});

const rawLpbCardSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  edid: z.union([z.string(), z.number()]).transform(String),
  slug: z.string().optional().default(""),
  name: z.string().min(1),
  rarity: z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .transform((v) => (v == null ? "4" : String(v))),
  race: z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .transform((v) => (v == null ? null : String(v))),
  type: z.union([z.string(), z.number()]).transform(String),
  keywords: z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .transform((v) => (v == null ? undefined : String(v))),
  cost: z.union([z.string(), z.number()]).nullable().optional(),
  damage: z.union([z.string(), z.number()]).nullable().optional(),
  ability: z.string().nullable().optional(),
  flavour: z.string().nullable().optional(),
  ed_edid: z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .transform((v) => (v == null ? undefined : String(v))),
  ed_slug: z.string().nullable().optional(),
});

const rawElMetaCardSchema = z.object({
  Id: z.union([z.string(), z.number()]).optional(),
  Nombre: z.unknown(),
  Tipo: z.unknown(),
  Raza: z.unknown().optional(),
  Coste: z.unknown().optional(),
  Fuerza: z.unknown().optional(),
  Rareza: z.unknown().optional(),
  Habilidad: z.unknown().optional(),
  Kit: z.unknown().optional(),
  Ruta: z.unknown().optional(),
  Edicion: z.unknown().optional(),
});

type ReikoCard = z.infer<typeof reikoCardSchema>;
type RawLpbCard = z.infer<typeof rawLpbCardSchema>;
type RawElMetaCard = z.infer<typeof rawElMetaCardSchema>;

export interface CanonicalVariantGameplay {
  cost: number | null;
  damage: number | null;
  ability: string;
}

export interface CanonicalVariantInput extends CanonicalVariantGameplay {
  imageUrl: string;
  source: string;
  printingLabel: string;
  isRework?: boolean;
}

export interface CanonicalVariantRecord extends CanonicalVariantGameplay {
  variantKey: string;
  imageUrl: string;
  source: string;
  printingLabel: string;
  isRework: boolean;
  isDefault: boolean;
}

export interface CanonicalVariantOwner {
  banlistKey: string;
  variants: CanonicalVariantRecord[];
}

interface CanonicalCardRecord extends CanonicalVariantOwner {
  id: number;
  edid: string;
  slug: string;
  name: string;
  normalizedName: string;
  banlistKey: string;
  editionSlug: PrimerBloqueEditionSlug;
  typeSlug: "aliado" | "talisman" | "arma" | "totem" | "oro";
  raceSlug: PrimerBloqueRaceSlug;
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
  semantics?: ReturnType<typeof resolveCardSemanticsWithCache>;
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
  const num = hash.readUInt32BE(0) % 899_000_000;
  return 100_000 + num;
}

function slugify(input: string): string {
  return normalizeCardName(input)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildCanonicalVariantKey(cardKey: string, imageUrl: string): string {
  const imageHash = crypto.createHash("sha256").update(imageUrl.trim()).digest("hex");
  return `canonical:${normalizeBanlistKey(cardKey)}:${imageHash}`;
}

export function detectVariantIsRework(
  classic: CanonicalVariantGameplay | null | undefined,
  candidate: CanonicalVariantGameplay & { isRework?: boolean },
): boolean {
  if (candidate.isRework !== undefined) return candidate.isRework;
  if (!classic) return false;
  return (
    classic.cost !== candidate.cost ||
    classic.damage !== candidate.damage ||
    (!isPlaceholderAbility(classic.ability) &&
      !isPlaceholderAbility(candidate.ability) &&
      cleanText(classic.ability) !== cleanText(candidate.ability))
  );
}

export function upsertCanonicalVariant(
  card: CanonicalVariantOwner,
  input: CanonicalVariantInput,
): CanonicalVariantRecord {
  const imageUrl = input.imageUrl.trim();
  const existing = card.variants.find((variant) => variant.imageUrl === imageUrl);
  const classic = card.variants.find((variant) => !variant.isRework) ?? card.variants[0];
  const isRework = detectVariantIsRework(classic, input);

  if (existing) {
    existing.source = input.source;
    existing.printingLabel = input.printingLabel;
    existing.cost = input.cost;
    existing.damage = input.damage;
    existing.ability = cleanText(input.ability);
    existing.isRework = existing.isRework || isRework;
    return existing;
  }

  const variant: CanonicalVariantRecord = {
    variantKey: buildCanonicalVariantKey(card.banlistKey, imageUrl),
    source: input.source,
    printingLabel: input.printingLabel,
    imageUrl,
    isRework,
    cost: input.cost,
    damage: input.damage,
    ability: cleanText(input.ability),
    isDefault: false,
  };
  card.variants.push(variant);
  return variant;
}

function sanitizeElMetaStr(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = String(val).trim();
  if (!str || /^nan$/i.test(str) || /^null$/i.test(str) || /^undefined$/i.test(str)) {
    return "";
  }
  return str;
}

function sanitizeElMetaInt(val: unknown): number | null {
  const s = sanitizeElMetaStr(val);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.trunc(n) : null;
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

function mapRaceSlug(raw: string | null | undefined): PrimerBloqueRaceSlug | null {
  if (!raw) return "noraza";
  const norm = normalizeCardName(raw);
  if (!norm || norm === "sin raza" || norm === "noraza" || norm === "nan") return "noraza";
  if (norm === "caballero") return "caballero";
  if (norm === "dragon") return "dragon";
  if (norm === "faerie") return "faerie";
  if (norm === "heroe") return "heroe";
  if (norm === "olimpico") return "olimpico";
  if (norm === "titan") return "titan";
  if (norm === "defensor") return "defensor";
  if (norm === "desafiante") return "desafiante";
  if (norm === "sombra") return "sombra";
  if (norm === "eterno") return "eterno";
  if (norm === "faraon") return "faraon";
  if (norm === "sacerdote") return "sacerdote";
  return null;
}

export function detectPrimerBloqueSubtypes(name: string, ability: string): string {
  const normName = normalizeCardName(name);
  const normAb = normalizeCardName(ability);
  const found: string[] = [];

  if (/\bdraco\b/.test(normName) || /\baliados?\s+draco\b/.test(normAb)) {
    found.push("Draco");
  }
  if (/^sir\b/.test(normName) || /\baliados?\s+sir\b/.test(normAb)) {
    found.push("Sir");
  }
  if (/\bgoblin\b/.test(normName) || /\bgoblin\b/.test(normAb)) {
    found.push("Goblin");
  }
  if (/\bamazonas?\b/.test(normName) || /\bamazonas?\b/.test(normAb)) {
    found.push("Amazona");
  }
  if (/\bmusas?\b/.test(normName) || /\bmusas?\b/.test(normAb)) {
    found.push("Musa");
  }
  if (/\bminotauros?\b/.test(normName) || /\bminotauros?\b/.test(normAb)) {
    found.push("Minotauro");
  }

  return found.join(",");
}

function mergeSubtypes(existing: string, incoming: string): string {
  const set = new Set<string>();
  for (const raw of `${existing},${incoming}`.split(",")) {
    const clean = raw.trim();
    if (clean) set.add(clean);
  }
  return [...set].join(",");
}

function isPlaceholderAbility(ability: string): boolean {
  const clean = cleanText(ability);
  if (!clean) return true;
  if (/recordar\s+errata/i.test(clean)) return true;
  if (/^(pendiente|sin texto|todo|nan)$/i.test(clean)) return true;
  return false;
}

function buildElMetaImageUrl(ruta: string): string {
  const trimmed = ruta.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanRuta = trimmed.replace(/^\/+/, "").replace(/\.png$/i, ".webp");
  const safeSegments = cleanRuta
    .split("/")
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..")
    .map((seg) => encodeURIComponent(seg));
  if (safeSegments.length === 0) return "";
  return `${ELMETA_IMAGE_BASE}/${safeSegments.join("/")}`;
}

/**
 * Parser estático seguro para `cards.js` (CERO `eval` y CERO `node:vm`).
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

  let out = "";
  inString = null;
  escaped = false;

  for (let i = 0; i < arrayLiteral.length; i++) {
    const ch = arrayLiteral[i]!;

    if (inString) {
      if (escaped) {
        if (ch === "'") {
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
      while (i < arrayLiteral.length - 1 && !(arrayLiteral[i] === "*" && arrayLiteral[i + 1] === "/"))
        i++;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
      out += '"';
      continue;
    }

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
      out += ident === "undefined" ? "null" : ident;
      i = j - 1;
      continue;
    }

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
    headers: { "User-Agent": "myl-deckbuilder-sync/3.0" },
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

async function loadReikoPrimerBloqueCards(options?: {
  preferSnapshot?: boolean;
}): Promise<{ cards: ReikoCard[]; skipped: number; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, "reiko-primer-bloque.json");

  const readSnap = async (): Promise<{
    cards: ReikoCard[];
    skipped: number;
    source: "snapshot";
  } | null> => {
    try {
      const parsed = z
        .array(reikoCardSchema)
        .parse(JSON.parse(await fs.readFile(snapshotPath, "utf8")));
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

    const pbCards: ReikoCard[] = [];
    let skipped = 0;
    for (const item of rawList) {
      const res = reikoCardSchema.safeParse(item);
      if (!res.success) {
        skipped += 1;
        continue;
      }
      if (!REIKO_LABEL_TO_EDITION.has(res.data.edition)) continue;
      if (res.data.isCosmetic) continue;
      pbCards.push(res.data);
    }

    if (pbCards.length < MIN_REIKO_PB_CARDS) {
      throw new Error(
        `Payload remoto de Reiko PBX incompleto (${pbCards.length} cartas < mínimo ${MIN_REIKO_PB_CARDS}); se aborta sobrescritura de snapshot.`,
      );
    }

    await writeSnapshotAtomic(snapshotPath, pbCards);
    return { cards: pbCards, skipped, source: "remote" };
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
    if (payload.cards.length < MIN_LPB4_CARDS) {
      throw new Error(
        `Payload remoto de LPB 4.0 incompleto (${payload.cards.length} cartas < mínimo ${MIN_LPB4_CARDS}).`,
      );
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

async function loadElMetaEditionCards(
  elmetaParam: string,
  options?: { preferSnapshot?: boolean },
): Promise<{ cards: RawElMetaCard[]; source: "remote" | "snapshot" }> {
  const snapshotPath = path.join(SNAPSHOTS_DIR, `elmeta-${elmetaParam}.json`);
  const payloadSchema = z.object({
    data: z.array(rawElMetaCardSchema),
  });

  const readSnap = async (): Promise<{ cards: RawElMetaCard[]; source: "snapshot" } | null> => {
    try {
      const parsed = payloadSchema.parse(JSON.parse(await fs.readFile(snapshotPath, "utf8")));
      return { cards: parsed.data, source: "snapshot" };
    } catch {
      return null;
    }
  };

  if (options?.preferSnapshot) {
    const snap = await readSnap();
    if (snap) return snap;
  }

  try {
    const url = `${ELMETA_API_BASE}?edition=${encodeURIComponent(elmetaParam)}`;
    const text = await fetchTextBounded(url, 30_000);
    const parsed = payloadSchema.parse(JSON.parse(text));
    if (parsed.data.length < 100) {
      throw new Error(
        `Payload remoto de ElMeta (${elmetaParam}) incompleto (${parsed.data.length} filas).`,
      );
    }
    await writeSnapshotAtomic(snapshotPath, parsed);
    return { cards: parsed.data, source: "remote" };
  } catch (err) {
    const fallback = await readSnap();
    if (fallback) {
      console.warn(`Fallo descarga remota ElMeta (${elmetaParam}); usando snapshot local:`, err);
      return fallback;
    }
    console.warn(`ElMeta (${elmetaParam}) no disponible y sin snapshot local:`, err);
    return { cards: [], source: "snapshot" };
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

function resolveUniqueIdsAndEdids(records: Iterable<CanonicalCardRecord>): void {
  const ordered = [...records].sort((a, b) => a.banlistKey.localeCompare(b.banlistKey));
  const usedIds = new Set<number>();
  const usedEdidsByEdition = new Map<string, Set<string>>();
  for (const card of ordered) {
    let candidate = card.id;
    while (usedIds.has(candidate)) {
      candidate += 1;
    }
    card.id = candidate;
    usedIds.add(candidate);

    let edSet = usedEdidsByEdition.get(card.editionSlug);
    if (!edSet) {
      edSet = new Set<string>();
      usedEdidsByEdition.set(card.editionSlug, edSet);
    }
    if (edSet.has(card.edid)) {
      let suffix = 2;
      while (edSet.has(`${card.edid}-${suffix}`)) suffix += 1;
      card.edid = `${card.edid}-${suffix}`;
    }
    edSet.add(card.edid);
  }
}

async function runSyncPrimerBloqueCatalog(options?: {
  preferSnapshot?: boolean;
}): Promise<SyncReport> {
  const [reikoRes, lpb4Res, banlist, ...elmetaResults] = await Promise.all([
    loadReikoPrimerBloqueCards(options),
    loadLpb4Cards(options),
    fetchOfficialPrimerBloqueBanlist(options),
    ...CANONICAL_EDITIONS.map((ed) => loadElMetaEditionCards(ed.elmetaParam, options)),
  ]);

  const banKeySet = new Set(banlist.rules.map((r) => r.normalizedName));
  const canonicalMap = new Map<string, CanonicalCardRecord>();
  const skippedByEdition = new Map<PrimerBloqueEditionSlug, number>();
  const bumpSkipped = (ed: PrimerBloqueEditionSlug) =>
    skippedByEdition.set(ed, (skippedByEdition.get(ed) ?? 0) + 1);

  // =========================================================================
  // CAPA 1: Base canónica deduplicada de Reiko PBX (los 4 bloques PB)
  // =========================================================================
  for (const rc of reikoRes.cards) {
    const editionSlug = REIKO_LABEL_TO_EDITION.get(rc.edition);
    if (!editionSlug) continue;

    const typeSlug = mapTypeSlug(rc.type);
    const raceSlug = typeSlug === "aliado" ? mapRaceSlug(rc.race) : "noraza";
    if (!typeSlug || !raceSlug) {
      bumpSkipped(editionSlug);
      continue;
    }

    const ability = cleanText(rc.description);
    const isGold = typeSlug === "oro";
    const isBasicGold = isGold && ability.length === 0;
    const isUnique =
      !isBasicGold && (Boolean(rc.isUnique) || UNIQUE_CLAUSE_REGEX.test(ability));

    const name = formatCardName(rc.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);
    const subtypes = detectPrimerBloqueSubtypes(name, ability);
    const editionTitle =
      CANONICAL_EDITIONS.find((e) => e.slug === editionSlug)?.title ?? rc.edition;

    const cost = isGold ? null : (rc.cost ?? null);
    const damage = typeSlug === "aliado" ? (rc.power ?? null) : null;
    const variantInput: CanonicalVariantInput = {
      imageUrl: rc.image,
      source: "reiko-pbx",
      printingLabel: `${editionTitle} (${rc.isRework ? "Rework" : "Clásica"})`,
      cost,
      damage,
      ability,
      isRework: Boolean(rc.isRework),
    };
    const prev = canonicalMap.get(banlistKey);
    if (prev && prev.isRework && !rc.isRework) {
      upsertCanonicalVariant(prev, variantInput);
      if (!prev.printings.includes(editionTitle)) {
        prev.printings.push(editionTitle);
      }
      continue;
    }
    const mergedPrintings = prev
      ? Array.from(new Set([...prev.printings, editionTitle]))
      : [editionTitle];

    const record: CanonicalCardRecord = {
      id: stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: `REIKO-${rc.id}`,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug,
      typeSlug,
      raceSlug,
      raritySlug: isBasicGold ? "oro" : "real",
      cost,
      damage,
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
      printings: mergedPrintings,
      imageUrl: rc.image,
      rawJson: rc as unknown as Record<string, unknown>,
      variants: prev?.variants ?? [],
    };
    canonicalMap.set(banlistKey, record);
    upsertCanonicalVariant(record, variantInput);
  }

  // =========================================================================
  // CAPA 2: Leyendas Primer Bloque 4.0 (400 cartas en los 4 bloques PB)
  // =========================================================================
  for (const raw of lpb4Res.cards) {
    const typeSlug = LPB_TYPE_MAP[raw.type];
    if (!typeSlug) continue;

    const name = formatCardName(raw.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);

    // Excluir cartas de la mini-edición especial Drácula (no legal en Racial Edición)
    const normAbility = normalizeCardName(cleanText(raw.ability));
    if (/\bdracula\b/i.test(normalizedName) || /\bdracula\b/i.test(normAbility)) {
      continue;
    }

    const existing = canonicalMap.get(banlistKey);
    const mappedRace = raw.race ? LPB_RACE_MAP[raw.race] : undefined;
    const allyEdition = mappedRace ? RACE_TO_EDITION.get(mappedRace) : undefined;
    const supportEdition = LPB4_SUPPORT_EDITION_BY_KEY[banlistKey];
    const targetEdition: PrimerBloqueEditionSlug | undefined =
      existing?.editionSlug ?? (typeSlug === "aliado" ? allyEdition : supportEdition);

    if (!targetEdition) {
      continue;
    }

    const ability = cleanText(raw.ability);
    const cost = typeSlug === "oro" ? null : parseNullableInt(raw.cost);
    const damage = typeSlug === "aliado" ? parseNullableInt(raw.damage) : null;
    const hasValidAbility = !isPlaceholderAbility(ability);
    const imageUrl = `${env.mylApiBaseUrl}/static/cards/${encodeURIComponent(raw.ed_edid || "126")}/${encodeURIComponent(raw.edid)}.png`;

    if (existing) {
      upsertCanonicalVariant(existing, {
        imageUrl,
        source: "myl-lpb4",
        printingLabel: "Leyendas PB 4.0",
        cost,
        damage,
        ability,
      });
      if (!existing.printings.includes("Leyendas PB 4.0")) {
        existing.printings.push("Leyendas PB 4.0");
      }
      const lpbKeywords = parseNullableInt(raw.keywords) ?? 0;
      if ((lpbKeywords & KEYWORD_MERCENARIO_FLAG) === KEYWORD_MERCENARIO_FLAG) {
        existing.keywordsMask |= KEYWORD_MERCENARIO_FLAG;
      }
      // Solo rellenar texto si la carta previa carecía de habilidad (evita falsos REWORK por diferencias de redacción)
      if (hasValidAbility && existing.ability.length === 0) {
        existing.ability = ability;
        if (existing.typeSlug === "oro") {
          existing.isBasicGold = false;
        }
        if (cost !== null && existing.cost === null) existing.cost = cost;
        if (damage !== null && existing.damage === null) existing.damage = damage;
        const isUnique =
          !existing.isBasicGold && ((lpbKeywords & 1) === 1 || UNIQUE_CLAUSE_REGEX.test(ability));
        existing.isUnique = isUnique;
        existing.keywordsMask = isUnique ? existing.keywordsMask | 1 : existing.keywordsMask & ~1;
      }
      existing.subtypes = mergeSubtypes(
        existing.subtypes,
        detectPrimerBloqueSubtypes(name, existing.ability),
      );
      continue;
    }

    // Descartar entradas corruptas/typos de api.myl.cl sin coste ni texto válido
    if (typeSlug !== "oro" && cost === null && !hasValidAbility) {
      bumpSkipped(targetEdition);
      continue;
    }

    const raceSlug: PrimerBloqueRaceSlug =
      typeSlug === "aliado" ? (mappedRace ?? "noraza") : "noraza";
    const keywordsMask = parseNullableInt(raw.keywords) ?? 0;
    const isBasicGold = typeSlug === "oro" && ability.length === 0;
    const isUnique =
      !isBasicGold && ((keywordsMask & 1) === 1 || UNIQUE_CLAUSE_REGEX.test(ability));
    const classification = classifyPrimerBloqueCard({
      typeId: TYPE_BY_SLUG.get(typeSlug) ?? 1,
      rarityId: isBasicGold ? 7 : 4,
      ability,
      keywordsMask: isUnique ? keywordsMask | 1 : keywordsMask & ~1,
    });

    const record: CanonicalCardRecord = {
      id: stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: `LPB4-${raw.edid}`,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug: targetEdition,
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
      subtypes: detectPrimerBloqueSubtypes(name, ability),
      sourceTag: "myl-lpb4",
      printings: ["Leyendas PB 4.0"],
      imageUrl,
      rawJson: raw as unknown as Record<string, unknown>,
      variants: [],
    };
    canonicalMap.set(banlistKey, record);
    upsertCanonicalVariant(record, {
      imageUrl,
      source: "myl-lpb4",
      printingLabel: "Leyendas PB 4.0",
      cost,
      damage,
      ability,
    });
  }

  // =========================================================================
  // CAPA 3: ElMeta 2024–2026 (Toolkit PB 2026, Campaña Toolkit, Lootbox 2025/2026,
  // Colmillos de Avalón/Inframundo, Kit de Batalla de Ra y faltantes de Banlist)
  // =========================================================================
  for (let idx = 0; idx < CANONICAL_EDITIONS.length; idx++) {
    const defaultEdition = CANONICAL_EDITIONS[idx]!.slug;
    const elmetaCards = elmetaResults[idx]?.cards ?? [];

    for (const raw of elmetaCards) {
      const rawName = sanitizeElMetaStr(raw.Nombre);
      const rawType = sanitizeElMetaStr(raw.Tipo);
      const rawKit = sanitizeElMetaStr(raw.Kit).toLowerCase();
      if (!rawName || !rawType) continue;

      // Filtrar variantes cosméticas inequívocas y sufijos condicionales solo si la carta base ya existe
      if (STRICT_COSMETIC_SUFFIX_REGEX.test(rawName)) continue;
      if (/^oro\s+inicial$/i.test(rawName)) continue;
      if (CONDITIONAL_COSMETIC_SUFFIX_REGEX.test(rawName)) {
        const baseName = rawName.replace(CONDITIONAL_COSMETIC_SUFFIX_REGEX, "").trim();
        if (canonicalMap.has(normalizeBanlistKey(baseName))) {
          continue;
        }
      }

      const typeSlug = mapTypeSlug(rawType);
      if (!typeSlug) continue;

      const raceSlug =
        typeSlug === "aliado" ? mapRaceSlug(sanitizeElMetaStr(raw.Raza)) : "noraza";
      if (!raceSlug) continue;

      const name = formatCardName(rawName);
      const normalizedName = normalizeCardName(name);
      const banlistKey = normalizeBanlistKey(name);
      const existing = canonicalMap.get(banlistKey);
      const kitLabel = ELMETA_KIT_LABELS[rawKit] ?? rawKit;
      const ability = cleanText(sanitizeElMetaStr(raw.Habilidad));
      const cost = typeSlug === "oro" ? null : sanitizeElMetaInt(raw.Coste);
      const damage = typeSlug === "aliado" ? sanitizeElMetaInt(raw.Fuerza) : null;
      const ruta = sanitizeElMetaStr(raw.Ruta);
      const imageUrl =
        VERIFIED_IMAGE_OVERRIDES[normalizedName] ?? (ruta ? buildElMetaImageUrl(ruta) : "");
      const variantInput: CanonicalVariantInput = {
        imageUrl,
        source: `elmeta-${rawKit || "pb"}`,
        printingLabel: kitLabel || "Primer Bloque 2025/2026",
        cost,
        damage,
        ability,
        isRework: /rework|25 aniversario/i.test(kitLabel) ? true : undefined,
      };

      if (existing) {
        upsertCanonicalVariant(existing, variantInput);
        if (kitLabel && ELMETA_MODERN_KITS.has(rawKit) && !existing.printings.includes(kitLabel)) {
          existing.printings.push(kitLabel);
        }
        continue;
      }

      // Solo incorporar nuevas cartas desde kits modernos 2024–2026 o si pertenecen a la banlist oficial
      const isModernKit = ELMETA_MODERN_KITS.has(rawKit);
      const isOnBanlist = banKeySet.has(banlistKey);
      if (!isModernKit && !isOnBanlist) continue;

      const edCode = sanitizeElMetaStr(raw.Edicion).toLowerCase();
      const editionSlug: PrimerBloqueEditionSlug =
        (typeSlug === "aliado" ? RACE_TO_EDITION.get(raceSlug) : undefined) ??
        ELMETA_EDITION_CODE_MAP[edCode] ??
        defaultEdition;

      const isGold = typeSlug === "oro";
      // Las cartas de ElMeta de kits 2025-2026 con Habilidad="NaN" NO son Oros básicos ilimitados:
      // son Oros con habilidad cuyo texto aún no se digitalizó en ElMeta (por ej. Estrella de Belén,
      // Torc Fianna, Nudo de Isis, Diente de la Bestia, Vínculo del Aullido).
      const isBasicGold =
        isGold &&
        ability.length === 0 &&
        /^(oro|espada sagrada|helenica|hijos de daana|dominios de ra|encrucijada)$/i.test(
          normalizedName,
        );
      const isUnique = !isBasicGold && UNIQUE_CLAUSE_REGEX.test(ability);
      const rawId = sanitizeElMetaStr(raw.Id) || slugify(name);

      const record: CanonicalCardRecord = {
        id: stableCardIdFromKey(`canonical:${banlistKey}`),
        edid: `ELMETA-${rawId}`,
        slug: slugify(name),
        name,
        normalizedName,
        banlistKey,
        editionSlug,
        typeSlug,
        raceSlug: typeSlug === "aliado" ? raceSlug : "noraza",
        raritySlug: isBasicGold ? "oro" : "real",
        cost,
        damage,
        ability,
        flavour: "",
        keywordsMask: isUnique ? 1 : 0,
        isUnique,
        isBasicGold,
        isRework: false,
        isOroInicial: false,
        banStatus: "legal",
        banLimit: null,
        maxCopies: DEFAULT_MAX_COPIES,
        subtypes: detectPrimerBloqueSubtypes(name, ability),
        sourceTag: `elmeta-${rawKit || "pb"}`,
        printings: [kitLabel || "Primer Bloque 2025/2026"],
        imageUrl,
        rawJson: raw as unknown as Record<string, unknown>,
        variants: [],
      };
      canonicalMap.set(banlistKey, record);
      upsertCanonicalVariant(record, variantInput);
    }
  }

  // =========================================================================
  // CAPA 3.5: Suplemento oficial de habilidades 2024–2026 (Oráculos blog.myl.cl)
  // Rellena las 54 cartas de ElMeta que venían con texto vacío/NaN
  // =========================================================================
  for (const [banlistKey, patch] of Object.entries(MISSING_ABILITIES_2025_2026)) {
    const rec = canonicalMap.get(banlistKey);
    if (!rec) continue;
    if (patch.canonicalName) {
      rec.name = patch.canonicalName;
      rec.normalizedName = normalizeCardName(patch.canonicalName);
      rec.slug = slugify(patch.canonicalName);
    }
    if (isPlaceholderAbility(rec.ability)) {
      rec.ability = cleanText(patch.ability);
      const sourceVariant = rec.variants.find((variant) => variant.imageUrl === rec.imageUrl);
      if (sourceVariant && isPlaceholderAbility(sourceVariant.ability)) {
        sourceVariant.ability = rec.ability;
      }
    }
    if (rec.typeSlug === "oro" && rec.ability.length > 0) {
      rec.isBasicGold = false;
      rec.raritySlug = rec.raritySlug === "oro" ? "real" : rec.raritySlug;
    }
    if (patch.isUnique || UNIQUE_CLAUSE_REGEX.test(rec.ability)) {
      rec.isUnique = true;
      rec.keywordsMask |= 1;
    }
    if (patch.subtypes) {
      rec.subtypes = mergeSubtypes(rec.subtypes, patch.subtypes);
    }
    rec.subtypes = mergeSubtypes(rec.subtypes, detectPrimerBloqueSubtypes(rec.name, rec.ability));
  }

  // =========================================================================
  // CAPA 4: Suplementos Oficiales Primer Bloque 2026
  // - Colecciones Raciales 2026 (CRPB26 + Buy-a-Box + Joya de Dragón)
  // - Kits de Batalla LPB 4.0 (Draco + Sidhe, exclusivas + reworks 25 Años)
  // - Temporada Juego Organizado Primer Bloque 2026 (15 cartas)
  // =========================================================================
  for (const sup of [...KIT_RACIAL_2026_CARDS, ...KITS_BATALLA_AND_JO_2026_CARDS]) {
    const name = formatCardName(sup.name);
    const normalizedName = normalizeCardName(name);
    const banlistKey = normalizeBanlistKey(name);
    const existing = canonicalMap.get(banlistKey);
    const printings = existing
      ? Array.from(new Set([...existing.printings, sup.editionLabel]))
      : [sup.editionLabel];

    const detectedSubtypes = mergeSubtypes(
      sup.subtypes ?? "",
      detectPrimerBloqueSubtypes(name, sup.ability),
    );
    const sourceTag = sup.code.startsWith("LPB4-")
      ? "lpb4-kits-2026"
      : sup.code.startsWith("JOPB26-")
        ? "jo-pb-2026"
        : "crpb-2026";

    const record: CanonicalCardRecord = {
      id: existing?.id ?? stableCardIdFromKey(`canonical:${banlistKey}`),
      edid: sup.code,
      slug: slugify(name),
      name,
      normalizedName,
      banlistKey,
      editionSlug: sup.editionSlug,
      typeSlug: sup.typeSlug,
      raceSlug: sup.raceSlug,
      raritySlug: sup.raritySlug,
      cost: sup.cost,
      damage: sup.damage,
      ability: cleanText(sup.ability),
      flavour: cleanText(sup.flavour),
      keywordsMask: sup.isUnique
        ? (existing?.keywordsMask ?? 0) | 1
        : (existing?.keywordsMask ?? 0) & ~1,
      isUnique: sup.isUnique,
      isBasicGold: false,
      isRework: sup.isRework || Boolean(existing?.isRework),
      isOroInicial: sup.isOroInicial,
      specialMaxCopies: sup.specialMaxCopies,
      banStatus: "legal",
      banLimit: null,
      maxCopies: sup.specialMaxCopies ?? DEFAULT_MAX_COPIES,
      subtypes: detectedSubtypes,
      sourceTag,
      printings,
      imageUrl: sup.imageUrl,
      rawJson: sup as unknown as Record<string, unknown>,
      variants: existing?.variants ?? [],
    };
    canonicalMap.set(banlistKey, record);
    upsertCanonicalVariant(record, {
      imageUrl: sup.imageUrl,
      source: sourceTag,
      printingLabel: sup.editionLabel,
      cost: sup.cost,
      damage: sup.damage,
      ability: sup.ability,
      isRework: sup.isRework,
    });
  }

  // =========================================================================
  // CAPA 5: Arte alternativo oficial publicado en blog.myl.cl
  // =========================================================================
  const blogAltArts = await loadBlogAltArts({
    canonicalKeys: new Set(canonicalMap.keys()),
    preferSnapshot: options?.preferSnapshot,
    snapshotsDir: SNAPSHOTS_DIR,
  });
  for (const item of blogAltArts) {
    const existing = canonicalMap.get(item.banlistKey);
    if (!existing) continue;
    upsertCanonicalVariant(existing, {
      source: "blog-myl",
      printingLabel: item.printingLabel,
      imageUrl: item.imageUrl,
      isRework: item.isRework,
      cost: existing.cost,
      damage: existing.damage,
      ability: existing.ability,
    });
  }

  // =========================================================================
  // CAPA 6: Guard de sanidad, IDs/edids únicos determinísticos y Banlist TAR/DAR
  // =========================================================================
  if (canonicalMap.size < MIN_CANONICAL_PB_CARDS) {
    throw new Error(
      `Abortando sync: catálogo resultante insuficiente (${canonicalMap.size} cartas < mínimo ${MIN_CANONICAL_PB_CARDS}). No se modificó PostgreSQL.`,
    );
  }
  resolveUniqueIdsAndEdids(canonicalMap.values());
  const banMap = new Map<string, { banStatus: BanStatus; maxCopies: number }>();
  for (const rule of banlist.rules) {
    banMap.set(rule.normalizedName, { banStatus: rule.banStatus, maxCopies: rule.maxCopies });
  }
  for (const record of canonicalMap.values()) {
    const defaultVariant =
      record.variants.find((variant) => variant.imageUrl === record.imageUrl.trim()) ??
      record.variants[0];
    for (const variant of record.variants) {
      variant.isDefault = variant === defaultVariant;
    }
    computeFinalCardLimits(record, banMap);
    record.semantics = resolveCardSemanticsWithCache({
      name: record.name,
      typeSlug: record.typeSlug,
      raceSlug: record.raceSlug,
      cost: record.cost,
      damage: record.damage,
      ability: record.ability,
      subtypes: record.subtypes,
      isUnique: record.isUnique,
      isBasicGold: record.isBasicGold,
      isOroInicial: record.isOroInicial,
    });
  }

  // =========================================================================
  // CAPA 7: Persistencia atómica en PostgreSQL + remapeo seguro de deck_cards
  // =========================================================================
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

    for (const t of CANONICAL_TYPES) {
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
    for (const r of CANONICAL_RACES) {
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
    for (const rar of CANONICAL_RARITIES) {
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

    for (const ed of CANONICAL_EDITIONS) {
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
      const editionId = EDITION_BY_SLUG.get(card.editionSlug)!;
      const typeId = TYPE_BY_SLUG.get(card.typeSlug)!;
      const raceId = RACE_BY_SLUG.get(card.raceSlug)!;
      const rarityId = RARITY_BY_SLUG.get(card.raritySlug) ?? 4;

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
      // Extraer y borrar las entradas viejas atómicamente antes de reinsertarlas bajo new_id
      // (evita duplicación si un oldId coincide con un canonicalId y clampa al max_copies vigente)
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

    const keepEditionIds = CANONICAL_EDITIONS.map((e) => e.id);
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

    const editionsSummary: EditionSyncSummary[] = CANONICAL_EDITIONS.map((ed) => ({
      slug: ed.slug,
      editionId: ed.id,
      title: ed.title,
      cardsSynced: countsByEdition.get(ed.slug) ?? 0,
      skippedCards: skippedByEdition.get(ed.slug) ?? 0,
      source: reikoRes.source,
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

export async function syncPrimerBloqueCatalog(options?: {
  preferSnapshot?: boolean;
}): Promise<SyncReport> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }
  activeSyncPromise = runSyncPrimerBloqueCatalog(options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

/** Alias de compatibilidad */
export const syncEspadaSagradaCatalog = syncPrimerBloqueCatalog;
