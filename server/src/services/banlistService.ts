import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeCardName } from "../domain/cardClassifier.js";
import type { BanStatus } from "../types/domain.js";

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
  editionScope: string;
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

// Alias conocidos entre la redacción del blog oficial y el nombre impreso en catálogo
const BANLIST_NAME_ALIASES: Record<string, string> = {
  "dama del lago": "la dama del lago",
};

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

// Fallback verificado contra blog.myl.cl (actualización 10-12-2026) por si blog.myl.cl no responde
const FALLBACK_ESPADA_SAGRADA_RULES: Array<{
  cardName: string;
  banStatus: BanStatus;
  maxCopies: number;
}> = [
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
  ].map((cardName) => ({ cardName, banStatus: "banned" as const, maxCopies: 0 })),
  ...[
    "La Dama del Lago",
    "Dragón Nival",
    "La Llama Fría",
    "Cultistas del Dragón",
    "Fe sin Límite",
    "Taliesin",
  ].map((cardName) => ({ cardName, banStatus: "limited-1" as const, maxCopies: 1 })),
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
  ].map((cardName) => ({ cardName, banStatus: "limited-2" as const, maxCopies: 2 })),
  { cardName: "Draco Águila", banStatus: "special-6", maxCopies: 6 },
];

export function decodeHtmlText(input: string): string {
  // 1. Remover tags HTML primero (antes de decodificar &lt;/&gt;)
  const stripped = input.replace(/<[^>]+>/g, " ");
  // 2. Decodificar entidades numéricas hex/dec y nombradas preservando mayúsculas
  return stripped
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_HTML_ENTITIES[name] ?? full)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeBanlistKey(name: string): string {
  const base = normalizeCardName(name)
    .replace(/['’‘`´\-–—.,:;!?&#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return BANLIST_NAME_ALIASES[base] ?? base;
}

function classifyTableContext(precedingText: string): { banStatus: BanStatus; maxCopies: number } | null {
  const norm = normalizeCardName(precedingText);
  // Buscar la última mención de sección antes de la tabla
  const bannedIdx = norm.lastIndexOf("cartas prohibidas");
  const lim1Idx = Math.max(
    norm.lastIndexOf("limitadas a 1 copia"),
    norm.lastIndexOf("limitadas a una copia"),
  );
  const lim2Idx = Math.max(
    norm.lastIndexOf("limitadas a 2 copias"),
    norm.lastIndexOf("limitadas a dos copias"),
  );

  const best = Math.max(bannedIdx, lim1Idx, lim2Idx);
  if (best === -1) return null;
  if (best === bannedIdx) return { banStatus: "banned", maxCopies: 0 };
  if (best === lim1Idx) return { banStatus: "limited-1", maxCopies: 1 };
  return { banStatus: "limited-2", maxCopies: 2 };
}

/**
 * Extrae las tablas oficiales (Prohibidas=0, Limitadas a 1=1, Limitadas a 2=2)
 * validando el contexto semántico y la columna exacta "Espada Sagrada".
 */
export function parseOfficialEspadaSagradaBanlistHtml(
  html: string,
  sourceUrl: string = OFFICIAL_BANLIST_PUBLIC_URL,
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
    const contextSlice = decodeHtmlText(html.slice(Math.max(0, tbl.index - 600), tbl.index));
    const semanticSpec = classifyTableContext(contextSlice);

    const rows = [...tbl.html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => r[0]);
    if (rows.length < 2) continue;

    // Buscar explícitamente la fila y columna del encabezado "Espada Sagrada" (nunca caer a col 0 a ciegas)
    let esColIndex = -1;
    let headerRowIndex = -1;
    for (let rIdx = 0; rIdx < Math.min(2, rows.length); rIdx++) {
      const cells = [...rows[rIdx]!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
        decodeHtmlText(c[1] ?? ""),
      );
      const foundIdx = cells.findIndex((c) => /^espada\s+sagrada$/i.test(c));
      if (foundIdx >= 0) {
        esColIndex = foundIdx;
        headerRowIndex = rIdx;
        break;
      }
    }
    if (esColIndex === -1) continue;

    const spec =
      semanticSpec ??
      (fallbackPositionalIndex < positionalFallbackSpecs.length
        ? positionalFallbackSpecs[fallbackPositionalIndex]
        : null);
    fallbackPositionalIndex += 1;
    if (!spec) continue;

    for (let rIdx = headerRowIndex + 1; rIdx < rows.length; rIdx++) {
      const cells = [...rows[rIdx]!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
        decodeHtmlText(c[1] ?? ""),
      );
      const rawName = (cells[esColIndex] ?? "").trim();
      if (!rawName || /^espada\s+sagrada$/i.test(rawName)) continue;

      const normalized = normalizeBanlistKey(rawName);
      if (!normalized) continue;

      const existing = byNormalized.get(normalized);
      // Nunca dejar que una regla menos restrictiva sobrescriba una más restrictiva
      if (existing && SEVERITY_RANK[existing.banStatus] > SEVERITY_RANK[spec.banStatus]) {
        continue;
      }

      byNormalized.set(normalized, {
        normalizedName: normalized,
        cardName: rawName.replace(/\s*[–—-]\s*/g, "-").replace(/[’‘]/g, "'"),
        editionScope: "espada-sagrada",
        banStatus: spec.banStatus,
        maxCopies: spec.maxCopies,
        sourceUrl,
      });
    }
  }

  // Comunicado oficial preventivo 2026 para Draco Águila rework (máx. 6 copias si no está en otra lista)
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

  return [...byNormalized.values()];
}

async function writeSnapshotAtomic(data: OfficialBanlistSnapshot): Promise<void> {
  await fs.mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
  const tmp = `${SNAPSHOT_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, SNAPSHOT_PATH);
}

export async function fetchOfficialEspadaSagradaBanlist(options?: {
  preferSnapshot?: boolean;
}): Promise<OfficialBanlistSnapshot> {
  if (options?.preferSnapshot) {
    try {
      const raw = JSON.parse(await fs.readFile(SNAPSHOT_PATH, "utf8")) as OfficialBanlistSnapshot;
      if (Array.isArray(raw.rules) && raw.rules.length > 0) {
        return { ...raw, source: "snapshot" };
      }
    } catch {
      // continuar a remoto/fallback
    }
  }

  try {
    const response = await fetch(OFFICIAL_BANLIST_POST_API, {
      headers: { Accept: "application/json", "User-Agent": "myl-deckbuilder-sync/2.0" },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) {
      const post = (await response.json()) as {
        modified?: string;
        modified_gmt?: string;
        link?: string;
        content?: { rendered?: string };
      };
      const link = post.link || OFFICIAL_BANLIST_PUBLIC_URL;
      const rules = parseOfficialEspadaSagradaBanlistHtml(post.content?.rendered ?? "", link);
      const hasBanned = rules.some((r) => r.banStatus === "banned");
      const hasLimited = rules.some((r) => r.banStatus === "limited-1" || r.banStatus === "limited-2");
      if (rules.length >= 15 && hasBanned && hasLimited) {
        const rawMod = post.modified_gmt || post.modified || new Date().toISOString();
        const modifiedAt = rawMod.endsWith("Z") ? rawMod : `${rawMod}Z`;
        const snapshot: OfficialBanlistSnapshot = {
          sourceUrl: link,
          modifiedAt,
          source: "remote",
          rules,
        };
        await writeSnapshotAtomic(snapshot);
        return snapshot;
      }
    }
  } catch (err) {
    console.warn("No se pudo descargar banlist en vivo de blog.myl.cl, usando snapshot/fallback:", err);
  }

  try {
    const raw = JSON.parse(await fs.readFile(SNAPSHOT_PATH, "utf8")) as OfficialBanlistSnapshot;
    if (Array.isArray(raw.rules) && raw.rules.length > 0) {
      return { ...raw, source: "snapshot" };
    }
  } catch {
    // usar fallback embebido
  }

  return {
    sourceUrl: OFFICIAL_BANLIST_PUBLIC_URL,
    modifiedAt: "2026-12-10T21:16:19Z",
    source: "fallback",
    rules: FALLBACK_ESPADA_SAGRADA_RULES.map((r) => ({
      normalizedName: normalizeBanlistKey(r.cardName),
      cardName: r.cardName,
      editionScope: "espada-sagrada",
      banStatus: r.banStatus,
      maxCopies: r.maxCopies,
      sourceUrl: OFFICIAL_BANLIST_PUBLIC_URL,
    })),
  };
}
