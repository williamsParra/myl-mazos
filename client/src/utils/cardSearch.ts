export type CardSearchScope = "all" | "name" | "ability";

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

export interface AbilitySnippet {
  text: string;
  segments: HighlightSegment[];
}

const MAX_TOKENS = 8;
const MIN_FUZZY_LENGTH = 5;

const SPANISH_STOPWORDS = new Set([
  "a",
  "al",
  "con",
  "de",
  "del",
  "e",
  "el",
  "en",
  "la",
  "las",
  "lo",
  "los",
  "o",
  "para",
  "por",
  "que",
  "se",
  "su",
  "sus",
  "tu",
  "tus",
  "u",
  "un",
  "una",
  "unas",
  "unos",
  "y",
]);

const MYL_SPANISH_EXPANSIONS: Array<{ triggers: string[]; variants: string[] }> = [
  {
    triggers: ["roba", "robar", "robo", "robas", "robara", "robaras", "robando", "robado", "robe", "robes", "roban"],
    variants: ["roba", "robar", "robo", "robe"],
  },
  {
    triggers: [
      "destierra",
      "desterrar",
      "destierro",
      "destierres",
      "destierre",
      "desterrado",
      "desterrada",
      "desterrados",
      "desterradas",
      "destierran",
      "detierra",
      "deterrar",
      "detierro",
      "exilia",
      "exiliar",
      "exilio",
    ],
    variants: ["destierra", "desterrar", "destierro", "destierre", "desterrad"],
  },
  {
    triggers: [
      "destruye",
      "destruir",
      "destruido",
      "destruida",
      "destruidos",
      "destruidas",
      "destruccion",
      "destruyas",
      "destruya",
      "destruyen",
      "destruyes",
    ],
    variants: ["destruy", "destrui", "destrucc"],
  },
  {
    triggers: ["anula", "anular", "anulacion", "anulado", "anulada", "anules", "anule", "anulan", "cancela", "cancelar"],
    variants: ["anul", "cancel"],
  },
  {
    triggers: ["baraja", "barajar", "barajado", "barajada", "barajes", "baraje", "barajan"],
    variants: ["baraj"],
  },
  {
    triggers: ["busca", "buscar", "buscador", "busques", "busque", "buscan", "tutor"],
    variants: ["busc", "busqu"],
  },
  {
    triggers: ["bota", "botar", "botado", "botada", "botas", "botan", "bote", "mill", "descarta", "descartar"],
    variants: ["bota", "botar", "botad", "bote", "descart"],
  },
  {
    triggers: ["sube", "subir", "subido", "subida", "devuelve", "devolver", "regresa", "regresar"],
    variants: ["sube", "subir", "subid", "devuelv", "devolv", "regres"],
  },
  {
    triggers: ["exhuma", "exhumar", "revive", "revivir", "cementerio"],
    variants: ["exhum", "cementerio"],
  },
  {
    triggers: ["genera", "generar", "generan", "ramp", "acelera", "acelerar"],
    variants: ["gener"],
  },
  {
    triggers: ["sacrifica", "sacrificar", "sacrificio", "sacrifiques", "sacrificado"],
    variants: ["sacrific"],
  },
  {
    triggers: ["bonifica", "bonificar", "bonificador", "buff", "gana", "ganan"],
    variants: ["bonific", "gana", "fuerza"],
  },
  {
    triggers: ["reduce", "reducir", "reduccion", "pierde", "pierden", "debuff"],
    variants: ["reduc", "pierd"],
  },
  {
    triggers: ["protege", "proteger", "proteccion"],
    variants: ["proteg", "inafectable", "indestructible", "indesterrable"],
  },
  {
    triggers: ["imbloqueable", "imbloqueables"],
    variants: ["imbloqueable"],
  },
];

const EXPANSION_MAP = new Map<string, string[]>();
for (const rule of MYL_SPANISH_EXPANSIONS) {
  for (const trigger of rule.triggers) {
    EXPANSION_MAP.set(trigger, rule.variants);
  }
}

export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];

  const cleaned = normalized
    .replace(/[^a-z0-9+\-\s]/g, " ")
    .replace(/(?<![a-z0-9])[+\-]+(?![0-9])/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  const rawTokens = cleaned.split(" ").filter(Boolean);
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const token of rawTokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    unique.push(token);
  }

  const filtered =
    unique.length > 1
      ? unique.filter((t) => /^\d+$/.test(t) || (t.length > 1 && !SPANISH_STOPWORDS.has(t)))
      : unique;

  return (filtered.length > 0 ? filtered : unique).slice(0, MAX_TOKENS);
}

export function expandTokenVariants(token: string): string[] {
  const norm = normalizeSearchText(token);
  if (!norm) return [];
  const mapped = EXPANSION_MAP.get(norm);
  if (!mapped) return [norm];
  return Array.from(new Set([norm, ...mapped]));
}

/**
 * Distancia de Levenshtein con corte temprano para tolerancia a 1 typo.
 */
function levenshteinWithinOne(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < lenA && j < lenB) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (lenA > lenB) {
        i += 1;
      } else if (lenB > lenA) {
        j += 1;
      } else {
        i += 1;
        j += 1;
      }
    }
  }

  if (i < lenA || j < lenB) {
    edits += 1;
  }

  return edits <= 1;
}

function matchesWordFuzzy(token: string, words: string[]): boolean {
  if (token.length < MIN_FUZZY_LENGTH || !/[a-z]/.test(token)) return false;
  for (const word of words) {
    if (word.length < MIN_FUZZY_LENGTH - 1) continue;
    if (levenshteinWithinOne(token, word)) return true;
    // También tolera 1 typo contra el prefijo de la palabra (ej. "detierra" vs "destierras")
    if (word.length > token.length && levenshteinWithinOne(token, word.slice(0, token.length))) {
      return true;
    }
  }
  return false;
}

export interface LocalSearchableCard {
  name: string;
  ability?: string | null;
  subtypes?: string | null;
  editionTitle?: string | null;
  typeName?: string | null;
}

export function matchesCardLocally(
  card: LocalSearchableCard,
  query: string,
  extraText = "",
  scope: CardSearchScope = "all",
): boolean {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return true;

  const rawTarget =
    scope === "name"
      ? card.name
      : scope === "ability"
        ? (card.ability ?? "")
        : `${card.name} ${card.ability ?? ""} ${card.subtypes ?? ""} ${card.editionTitle ?? ""} ${card.typeName ?? ""} ${extraText}`;

  const normalizedTarget = normalizeSearchText(rawTarget);
  if (!normalizedTarget) return false;

  const targetWords = normalizedTarget
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    const variants = expandTokenVariants(token);
    const hasSubstring = variants.some((v) => normalizedTarget.includes(v));
    if (hasSubstring) continue;

    if (matchesWordFuzzy(token, targetWords)) continue;

    return false;
  }

  return true;
}

interface NormalizedCharMap {
  norm: string;
  /** Índice en el string original por cada carácter en `norm`. */
  origIndex: number[];
}

function buildNormalizedCharMap(raw: string): NormalizedCharMap {
  let norm = "";
  const origIndex: number[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    const stripped = ch
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    for (let k = 0; k < stripped.length; k += 1) {
      norm += stripped[k]!;
      origIndex.push(i);
    }
  }

  return { norm, origIndex };
}

function findRangesInNormalized(
  norm: string,
  tokens: string[],
): Array<{ start: number; end: number }> {
  const allVariants = Array.from(
    new Set(tokens.flatMap((t) => expandTokenVariants(t)).filter(Boolean)),
  ).sort((a, b) => b.length - a.length);

  const ranges: Array<{ start: number; end: number }> = [];

  for (const variant of allVariants) {
    let idx = 0;
    while (idx < norm.length) {
      const found = norm.indexOf(variant, idx);
      if (found === -1) break;
      ranges.push({ start: found, end: found + variant.length });
      idx = found + Math.max(1, variant.length);
    }
  }

  // Fallback fuzzy si no hubo coincidencias exactas/variantes (ej. typo no listado)
  if (ranges.length === 0) {
    const wordRegex = /[a-z0-9]+/g;
    let match: RegExpExecArray | null;
    while ((match = wordRegex.exec(norm)) !== null) {
      const word = match[0];
      for (const token of tokens) {
        if (
          token.length >= MIN_FUZZY_LENGTH &&
          /[a-z]/.test(token) &&
          (levenshteinWithinOne(token, word) ||
            (word.length > token.length &&
              levenshteinWithinOne(token, word.slice(0, token.length))))
        ) {
          ranges.push({ start: match.index, end: match.index + word.length });
          break;
        }
      }
    }
  }

  if (ranges.length === 0) return [];

  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Array<{ start: number; end: number }> = [ranges[0]!];
  for (let i = 1; i < ranges.length; i += 1) {
    const prev = merged[merged.length - 1]!;
    const curr = ranges[i]!;
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged;
}

export function extractAbilitySnippet(
  ability: string | null | undefined,
  query: string,
  maxLength = 110,
): AbilitySnippet | null {
  const cleanedAbility = (ability ?? "").replace(/\s+/g, " ").trim();
  if (!cleanedAbility) return null;

  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return null;

  const { norm, origIndex } = buildNormalizedCharMap(cleanedAbility);
  const normRanges = findRangesInNormalized(norm, tokens);
  if (normRanges.length === 0) return null;

  // Mapear rangos normalizados a índices del texto original
  const origRanges = normRanges.map((r) => ({
    start: origIndex[r.start] ?? 0,
    end: (origIndex[Math.min(r.end - 1, origIndex.length - 1)] ?? cleanedAbility.length - 1) + 1,
  }));

  const first = origRanges[0]!;
  let winStart = 0;
  let winEnd = cleanedAbility.length;

  if (cleanedAbility.length > maxLength) {
    const matchCenter = Math.floor((first.start + first.end) / 2);
    winStart = Math.max(0, matchCenter - Math.floor(maxLength * 0.4));
    winEnd = Math.min(cleanedAbility.length, winStart + maxLength);
    if (winEnd - winStart < maxLength) {
      winStart = Math.max(0, winEnd - maxLength);
    }

    // Ajustar a bordes de palabra sin cortar la coincidencia
    if (winStart > 0) {
      const spaceAfter = cleanedAbility.indexOf(" ", winStart);
      if (spaceAfter !== -1 && spaceAfter < first.start) {
        winStart = spaceAfter + 1;
      }
    }
    if (winEnd < cleanedAbility.length) {
      const spaceBefore = cleanedAbility.lastIndexOf(" ", winEnd);
      if (spaceBefore !== -1 && spaceBefore >= first.end) {
        winEnd = spaceBefore;
      }
    }
  }

  const segments: HighlightSegment[] = [];
  if (winStart > 0) {
    segments.push({ text: "…", highlight: false });
  }

  let cursor = winStart;
  for (const range of origRanges) {
    if (range.end <= winStart) continue;
    if (range.start >= winEnd) break;

    const hlStart = Math.max(winStart, range.start);
    const hlEnd = Math.min(winEnd, range.end);

    if (hlStart > cursor) {
      segments.push({ text: cleanedAbility.slice(cursor, hlStart), highlight: false });
    }
    if (hlEnd > hlStart) {
      segments.push({ text: cleanedAbility.slice(hlStart, hlEnd), highlight: true });
    }
    cursor = Math.max(cursor, hlEnd);
  }

  if (cursor < winEnd) {
    segments.push({ text: cleanedAbility.slice(cursor, winEnd), highlight: false });
  }
  if (winEnd < cleanedAbility.length) {
    segments.push({ text: "…", highlight: false });
  }

  return {
    text: segments.map((s) => s.text).join(""),
    segments,
  };
}
