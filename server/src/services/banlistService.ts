import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeCardName } from "../domain/cardClassifier.js";
import type { BanStatus, PrimerBloqueEditionSlug } from "../types/domain.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOT_PATH = path.resolve(__dirname, "../../data/snapshots/banlist-racial-edicion.json");

export const OFFICIAL_BANLIST_POST_API =
  "https://blog.myl.cl/wp-json/wp/v2/posts/21514?_fields=id,date,modified,title,link,content";
export const OFFICIAL_BANLIST_PUBLIC_URL =
  "https://blog.myl.cl/banlist-racial-edicion-primer-bloque/";

export interface BanlistRuleEntry {
  normalizedName: string;
  cardName: string;
  editionScope: PrimerBloqueEditionSlug;
  banStatus: BanStatus;
  maxCopies: number;
  sourceUrl: string;
}

export interface OfficialBanlistSnapshot {
  sourceUrl: string;
  modifiedAt: string;
  source: "remote" | "snapshot" | "fallback";
  rules: BanlistRuleEntry[];
}

// Alias verificados entre la redacción del blog oficial, Reiko PBX, LPB 4.0 y ElMeta
const BANLIST_NAME_ALIASES: Record<string, string> = {
  "dama del lago": "la dama del lago",
  "flecha de lavas": "flechas de lava",
  berserker: "berserk",
  "montuhotep ii": "montuhopet ii",
  "mentuhotep ii": "montuhopet ii",
  "ma arrat an numan": "maarrat an numan",
  "cathbad el druida": "cathbadh el druida",
  "la traicion de mac alpin": "la traicion de macalpin",
  "regresar el dios": "regresa el dios",
  "web renpet": "wep renpet",
};

const MAX_BANLIST_PAYLOAD_BYTES = 2 * 1024 * 1024;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  ndash: "-",
  mdash: "-",
  aacute: "á",
  Aacute: "Á",
  eacute: "é",
  Eacute: "É",
  iacute: "í",
  Iacute: "Í",
  oacute: "ó",
  Oacute: "Ó",
  uacute: "ú",
  Uacute: "Ú",
  uuml: "ü",
  Uuml: "Ü",
  ntilde: "ñ",
  Ntilde: "Ñ",
};

const SEVERITY_RANK: Record<BanStatus, number> = {
  banned: 4,
  "limited-1": 3,
  "limited-2": 2,
  "special-6": 1,
  legal: 0,
};

const HEADER_TO_EDITION_SLUG: Array<{ pattern: RegExp; slug: PrimerBloqueEditionSlug }> = [
  { pattern: /^espada\s+sagrada$/i, slug: "espada-sagrada" },
  { pattern: /^hel[eé]nica$/i, slug: "helenica" },
  { pattern: /^hijos\s+de\s+daana$/i, slug: "hijos-de-daana" },
  { pattern: /^dominios\s+de\s+ra$/i, slug: "dominios-de-ra" },
];

// Fallback verificado contra blog.myl.cl (actualización 10-12-2026) — TODAS LAS 4 EDICIONES PB
const FALLBACK_PRIMER_BLOQUE_RULES: Array<{
  cardName: string;
  editionScope: PrimerBloqueEditionSlug;
  banStatus: BanStatus;
  maxCopies: number;
}> = [
  // --- PROHIBIDAS (0 copias) ---
  ...[
    "Ataque a Traición",
    "Juglares",
    "Felipe II",
    "Dragón Dorado",
    "Joyero",
    "Curandera",
    "Caballo Lunar",
    "Urisk",
    "Traficante de Esclavos",
    "Kernuac el Cazador",
    "Guerrero de la Libertad",
  ].map((cardName) => ({
    cardName,
    editionScope: "espada-sagrada" as const,
    banStatus: "banned" as const,
    maxCopies: 0,
  })),
  ...[
    "Hogar de Demonios",
    "Red de Aracne",
    "Rómulo y Remo",
    "Rayos",
    "Eolo",
    "Forma de Toro",
    "Furias",
    "Antorcha Olímpica",
    "César Augusto",
    "Marco Antonio",
  ].map((cardName) => ({
    cardName,
    editionScope: "helenica" as const,
    banStatus: "banned" as const,
    maxCopies: 0,
  })),
  {
    cardName: "Kobold",
    editionScope: "hijos-de-daana",
    banStatus: "banned",
    maxCopies: 0,
  },
  ...[
    "Bas-Pef",
    "Guiza",
    "Vuelta a lo primordial",
    "Yelmo Alejandrino",
    "Beni Hassam",
  ].map((cardName) => ({
    cardName,
    editionScope: "dominios-de-ra" as const,
    banStatus: "banned" as const,
    maxCopies: 0,
  })),

  // --- LIMITADAS A 1 COPIA ---
  ...[
    "La Dama del Lago",
    "Dragón Nival",
    "La Llama Fría",
    "Cultistas del Dragón",
    "Fe sin Límite",
    "Taliesin",
  ].map((cardName) => ({
    cardName,
    editionScope: "espada-sagrada" as const,
    banStatus: "limited-1" as const,
    maxCopies: 1,
  })),
  ...["Leucrota", "Aceite de Oliva", "La Ilíada"].map((cardName) => ({
    cardName,
    editionScope: "helenica" as const,
    banStatus: "limited-1" as const,
    maxCopies: 1,
  })),
  ...[
    "Gaitas",
    "Carmix",
    "Druida Maldito",
    "Ulster",
    "Cathbadh el Druida",
    "Pwyll",
    "Berserk",
    "Fergus",
    "Avalon",
    "Morir de Pie",
    "La Traición de Macalpin",
    "Marmita Druida",
  ].map((cardName) => ({
    cardName,
    editionScope: "hijos-de-daana" as const,
    banStatus: "limited-1" as const,
    maxCopies: 1,
  })),
  ...[
    "Baal-Zaphon",
    "Bennu",
    "Qer-Her",
    "Rito de Atón",
    "Flechas de Lava",
    "Jinetes de Fuego",
    "Tebas",
    "Nuh",
    "Jeroglíficos",
    "Ptolomeo II",
    "Furia Irracional",
    "Abu Simbel",
    "Mineros de Lapislázuli",
  ].map((cardName) => ({
    cardName,
    editionScope: "dominios-de-ra" as const,
    banStatus: "limited-1" as const,
    maxCopies: 1,
  })),

  // --- LIMITADAS A 2 COPIAS ---
  ...[
    "Mercaderes",
    "Ma'arrat an-Numán",
    "Herrero",
    "Alquimista",
    "Yvain del León",
    "Melisende",
    "Bola de Fuego",
    "Corona de Arturo",
    "Tótem de Nwyre",
    "Melchor",
    "Capa de Invisibilidad",
  ].map((cardName) => ({
    cardName,
    editionScope: "espada-sagrada" as const,
    banStatus: "limited-2" as const,
    maxCopies: 2,
  })),
  ...[
    "Idmon el Adivino",
    "Alejandro Magno",
    "Cantobele",
    "Helios",
    "Afrodita",
  ].map((cardName) => ({
    cardName,
    editionScope: "helenica" as const,
    banStatus: "limited-2" as const,
    maxCopies: 2,
  })),
  ...["Amergin el Druida", "Red de Plata", "Conand"].map((cardName) => ({
    cardName,
    editionScope: "hijos-de-daana" as const,
    banStatus: "limited-2" as const,
    maxCopies: 2,
  })),
  ...[
    "Kamose el Guerrero",
    "Qadesh",
    "Haquika",
    "Papiros de Lahún",
    "Aton",
    "Montuhopet II",
  ].map((cardName) => ({
    cardName,
    editionScope: "dominios-de-ra" as const,
    banStatus: "limited-2" as const,
    maxCopies: 2,
  })),

  // --- REGLA ESPECIAL PREVENTIVA 2026 ---
  {
    cardName: "Draco Águila",
    editionScope: "espada-sagrada",
    banStatus: "special-6",
    maxCopies: 6,
  },
];

export function decodeHtmlText(input: string): string {
  const stripped = input.replace(/<[^>]+>/g, " ");
  return stripped
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_HTML_ENTITIES[name] ?? full)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeBanlistKey(name: string): string {
  const base = normalizeCardName(name)
    .replace(/['’‘`´]/g, "")
    .replace(/[\-–—.,:;!?&#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return BANLIST_NAME_ALIASES[base] ?? base;
}

function classifyTableContext(
  precedingText: string,
): { banStatus: BanStatus; maxCopies: number } | "ignore" | null {
  const norm = normalizeCardName(precedingText);
  const bannedIdx = norm.lastIndexOf("cartas prohibidas");
  const lim1Idx = Math.max(
    norm.lastIndexOf("limitadas a 1 copia"),
    norm.lastIndexOf("limitadas a una copia"),
  );
  const lim2Idx = Math.max(
    norm.lastIndexOf("limitadas a 2 copias"),
    norm.lastIndexOf("limitadas a dos copias"),
  );
  const freedIdx = Math.max(
    norm.lastIndexOf("cartas liberadas"),
    norm.lastIndexOf("salen de la banlist"),
  );

  const best = Math.max(bannedIdx, lim1Idx, lim2Idx, freedIdx);
  if (best === -1) return null;
  if (best === freedIdx) return "ignore";
  if (best === bannedIdx) return { banStatus: "banned", maxCopies: 0 };
  if (best === lim1Idx) return { banStatus: "limited-1", maxCopies: 1 };
  return { banStatus: "limited-2", maxCopies: 2 };
}

function sanitizeHttpUrl(candidate: string | undefined, fallback: string): string {
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // URL inválida
  }
  return fallback;
}

function matchEditionHeader(cellText: string): PrimerBloqueEditionSlug | null {
  const trimmed = cellText.trim();
  for (const entry of HEADER_TO_EDITION_SLUG) {
    if (entry.pattern.test(trimmed)) {
      return entry.slug;
    }
  }
  return null;
}

/**
 * Extrae las 3 tablas oficiales (Prohibidas=0, Limitadas a 1=1, Limitadas a 2=2)
 * recorriendo TODAS las 4 columnas de Primer Bloque (Espada Sagrada, Helénica,
 * Hijos de Daana y Dominios de Ra) y separando celdas multilínea (<br>, </p>, </div>).
 */
export function parseOfficialPrimerBloqueBanlistHtml(
  html: string,
  sourceUrl: string = OFFICIAL_BANLIST_PUBLIC_URL,
  options?: { onlyEdition?: PrimerBloqueEditionSlug },
): BanlistRuleEntry[] {
  const tableRegex = /<table[\s\S]*?<\/table>/gi;
  const matchedTables: Array<{ html: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = tableRegex.exec(html)) !== null) {
    matchedTables.push({ html: m[0], index: m.index });
  }
  if (matchedTables.length === 0) return [];

  const byNormalized = new Map<string, BanlistRuleEntry>();
  let fallbackPositionalIndex = 0;
  const positionalFallbackSpecs: Array<{ banStatus: BanStatus; maxCopies: number }> = [
    { banStatus: "banned", maxCopies: 0 },
    { banStatus: "limited-1", maxCopies: 1 },
    { banStatus: "limited-2", maxCopies: 2 },
  ];

  for (const tbl of matchedTables) {
    const contextSlice = decodeHtmlText(html.slice(Math.max(0, tbl.index - 1200), tbl.index));
    const semanticSpec = classifyTableContext(contextSlice);
    if (semanticSpec === "ignore") continue;

    const rows = [...tbl.html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => r[0]);
    if (rows.length < 2) continue;

    // Detectar explícitamente qué columnas corresponden a los 4 bloques PB
    let headerRowIndex = -1;
    const colToEdition = new Map<number, PrimerBloqueEditionSlug>();
    for (let rIdx = 0; rIdx < Math.min(2, rows.length); rIdx++) {
      const cells = [...rows[rIdx]!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
        decodeHtmlText(c[1] ?? ""),
      );
      const foundCols = new Map<number, PrimerBloqueEditionSlug>();
      cells.forEach((cellText, idx) => {
        const slug = matchEditionHeader(cellText);
        if (slug) {
          foundCols.set(idx, slug);
        }
      });
      if (foundCols.size > 0) {
        headerRowIndex = rIdx;
        for (const [colIdx, slug] of foundCols.entries()) {
          colToEdition.set(colIdx, slug);
        }
        break;
      }
    }
    if (colToEdition.size === 0) continue;

    const spec =
      semanticSpec ??
      (fallbackPositionalIndex < positionalFallbackSpecs.length
        ? positionalFallbackSpecs[fallbackPositionalIndex]
        : null);
    fallbackPositionalIndex += 1;
    if (!spec) continue;

    for (let rIdx = headerRowIndex + 1; rIdx < rows.length; rIdx++) {
      const rawCells = [...rows[rIdx]!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(
        (c) => c[1] ?? "",
      );

      for (const [colIdx, editionSlug] of colToEdition.entries()) {
        if (options?.onlyEdition && options.onlyEdition !== editionSlug) continue;
        const cellHtml = rawCells[colIdx] ?? "";
        if (!cellHtml.trim()) continue;

        // Dividir celdas que contienen varias cartas separadas por <br>, </p> o </div>
        const fragments = cellHtml
          .split(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/i)
          .map((frag) => decodeHtmlText(frag))
          .filter(Boolean);

        for (const rawName of fragments) {
          if (matchEditionHeader(rawName)) continue;

          const normalized = normalizeBanlistKey(rawName);
          if (!normalized) continue;

          const existing = byNormalized.get(normalized);
          if (existing && SEVERITY_RANK[existing.banStatus] > SEVERITY_RANK[spec.banStatus]) {
            continue;
          }

          byNormalized.set(normalized, {
            normalizedName: normalized,
            cardName: rawName.replace(/\s*[–—-]\s*/g, "-").replace(/[’‘]/g, "'"),
            editionScope: editionSlug,
            banStatus: spec.banStatus,
            maxCopies: spec.maxCopies,
            sourceUrl,
          });
        }
      }
    }
  }

  // Comunicado oficial preventivo 2026 para Draco Águila rework (máx. 6 copias)
  if (!options?.onlyEdition || options.onlyEdition === "espada-sagrada") {
    const dracoAguilaKey = normalizeBanlistKey("Draco Águila");
    if (!byNormalized.has(dracoAguilaKey)) {
      byNormalized.set(dracoAguilaKey, {
        normalizedName: dracoAguilaKey,
        cardName: "Draco Águila",
        editionScope: "espada-sagrada",
        banStatus: "special-6",
        maxCopies: 6,
        sourceUrl,
      });
    }
  }

  return [...byNormalized.values()];
}

/** Alias de compatibilidad para tests/consumidores que filtran solo Espada Sagrada */
export function parseOfficialEspadaSagradaBanlistHtml(
  html: string,
  sourceUrl: string = OFFICIAL_BANLIST_PUBLIC_URL,
): BanlistRuleEntry[] {
  return parseOfficialPrimerBloqueBanlistHtml(html, sourceUrl, {
    onlyEdition: "espada-sagrada",
  });
}

function buildFallbackSnapshot(): OfficialBanlistSnapshot {
  const byKey = new Map<string, BanlistRuleEntry>();
  for (const r of FALLBACK_PRIMER_BLOQUE_RULES) {
    const normalizedName = normalizeBanlistKey(r.cardName);
    if (!byKey.has(normalizedName)) {
      byKey.set(normalizedName, {
        normalizedName,
        cardName: r.cardName,
        editionScope: r.editionScope,
        banStatus: r.banStatus,
        maxCopies: r.maxCopies,
        sourceUrl: OFFICIAL_BANLIST_PUBLIC_URL,
      });
    }
  }
  return {
    sourceUrl: OFFICIAL_BANLIST_PUBLIC_URL,
    modifiedAt: "2026-12-10T17:19:45",
    source: "fallback",
    rules: [...byKey.values()],
  };
}

async function writeSnapshotAtomic(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, content, "utf8");
  await fs.rename(tmpPath, filePath);
}

async function readLocalBanlistSnapshot(): Promise<OfficialBanlistSnapshot | null> {
  try {
    const raw = await fs.readFile(SNAPSHOT_PATH, "utf8");
    const parsed = JSON.parse(raw) as OfficialBanlistSnapshot;
    // Asegurar que el snapshot local ya tiene reglas de las 4 ediciones (>= 60 reglas)
    if (Array.isArray(parsed.rules) && parsed.rules.length >= 60) {
      return { ...parsed, source: "snapshot" };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchOfficialPrimerBloqueBanlist(options?: {
  preferSnapshot?: boolean;
}): Promise<OfficialBanlistSnapshot> {
  if (options?.preferSnapshot) {
    const cached = await readLocalBanlistSnapshot();
    if (cached) return cached;
    return buildFallbackSnapshot();
  }

  try {
    const response = await fetch(OFFICIAL_BANLIST_POST_API, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        "User-Agent": "myl-deckbuilder/3.0 (personal Primer Bloque TAR deckbuilder)",
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} al consultar banlist oficial en blog.myl.cl`);
    }

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BANLIST_PAYLOAD_BYTES) {
      throw new Error(`Banlist demasiado grande (${contentLength} bytes)`);
    }
    const rawText = await response.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BANLIST_PAYLOAD_BYTES) {
      throw new Error(`Banlist excede el límite de ${MAX_BANLIST_PAYLOAD_BYTES} bytes`);
    }

    const payload = JSON.parse(rawText) as {
      modified?: string;
      link?: string;
      content?: { rendered?: string };
    };
    const html = payload.content?.rendered ?? "";
    const sourceUrl = sanitizeHttpUrl(payload.link, OFFICIAL_BANLIST_PUBLIC_URL);
    const rules = parseOfficialPrimerBloqueBanlistHtml(html, sourceUrl);

    if (rules.length < 50) {
      throw new Error(`Se extrajeron muy pocas reglas de banlist (${rules.length})`);
    }

    const snapshot: OfficialBanlistSnapshot = {
      sourceUrl,
      modifiedAt: payload.modified ?? new Date().toISOString(),
      source: "remote",
      rules,
    };

    await writeSnapshotAtomic(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2));
    return snapshot;
  } catch (err) {
    console.warn(
      `[banlist] No se pudo obtener la banlist remota (${err instanceof Error ? err.message : String(err)}); usando respaldo local.`,
    );
    const cached = await readLocalBanlistSnapshot();
    if (cached) return cached;
    return buildFallbackSnapshot();
  }
}

/** Alias de compatibilidad */
export const fetchOfficialEspadaSagradaBanlist = fetchOfficialPrimerBloqueBanlist;
