import { normalizeCardName } from "./cardClassifier.js";
import type { FunctionalRole, KeywordTag } from "../types/domain.js";

export type CardSearchScope = "all" | "name" | "ability";

export interface ExpandedSearchToken {
  raw: string;
  variants: string[];
  roles: FunctionalRole[];
  keywords: KeywordTag[];
}

export interface CardSearchSqlResult {
  whereSql: string;
  relevanceOrderSql: string;
}

const MAX_TOKENS = 8;
const MIN_TRIGRAM_LENGTH = 5;
const TRIGRAM_SIMILARITY_THRESHOLD = 0.55;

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

interface TokenExpansionRule {
  triggers: string[];
  variants: string[];
  roles?: FunctionalRole[];
  keywords?: KeywordTag[];
}

const MYL_SPANISH_EXPANSIONS: TokenExpansionRule[] = [
  {
    triggers: ["roba", "robar", "robo", "robas", "robara", "robaras", "robando", "robado", "robe", "robes", "roban"],
    variants: ["roba", "robar", "robo", "robe"],
    roles: ["draw"],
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
    roles: ["exile"],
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
    roles: ["destroy"],
  },
  {
    triggers: ["anula", "anular", "anulacion", "anulado", "anulada", "anules", "anule", "anulan", "cancela", "cancelar"],
    variants: ["anul", "cancel"],
    roles: ["negate_cancel"],
  },
  {
    triggers: ["baraja", "barajar", "barajado", "barajada", "barajes", "baraje", "barajan"],
    variants: ["baraj"],
    roles: ["bounce_shuffle"],
  },
  {
    triggers: ["busca", "buscar", "buscador", "busques", "busque", "buscan", "tutor"],
    variants: ["busc", "busqu"],
    roles: ["tutor"],
  },
  {
    triggers: ["bota", "botar", "botado", "botada", "botas", "botan", "bote", "mill", "descarta", "descartar"],
    variants: ["bota", "botar", "botad", "bote", "descart"],
    roles: ["mill_opponent"],
  },
  {
    triggers: ["sube", "subir", "subido", "subida", "devuelve", "devolver", "regresa", "regresar"],
    variants: ["sube", "subir", "subid", "devuelv", "devolv", "regres"],
    roles: ["bounce_shuffle"],
  },
  {
    triggers: ["exhuma", "exhumar", "revive", "revivir", "cementerio"],
    variants: ["exhum", "cementerio"],
    roles: ["graveyard_recursion"],
  },
  {
    triggers: ["genera", "generar", "generan", "ramp", "acelera", "acelerar"],
    variants: ["gener"],
    roles: ["gold_ramp"],
  },
  {
    triggers: ["sacrifica", "sacrificar", "sacrificio", "sacrifiques", "sacrificado"],
    variants: ["sacrific"],
    roles: ["sacrifice_outlet"],
  },
  {
    triggers: ["bonifica", "bonificar", "bonificador", "buff", "gana", "ganan"],
    variants: ["bonific", "gana", "fuerza"],
    roles: ["buff"],
  },
  {
    triggers: ["reduce", "reducir", "reduccion", "pierde", "pierden", "debuff"],
    variants: ["reduc", "pierd"],
    roles: ["debuff"],
  },
  {
    triggers: ["protege", "proteger", "proteccion"],
    variants: ["proteg", "inafectable", "indestructible", "indesterrable"],
    roles: ["protection"],
  },
  {
    triggers: ["inafectable"],
    variants: ["inafectable"],
    roles: ["protection"],
    keywords: ["inafectable"],
  },
  {
    triggers: ["indestructible"],
    variants: ["indestructible"],
    roles: ["protection"],
    keywords: ["indestructible"],
  },
  {
    triggers: ["indesterrable"],
    variants: ["indesterrable"],
    roles: ["protection"],
    keywords: ["indesterrable"],
  },
  {
    triggers: ["imbloqueable", "imbloqueables"],
    variants: ["imbloqueable"],
    roles: ["evasion_unblockable"],
    keywords: ["imbloqueable"],
  },
  {
    triggers: ["furia"],
    variants: ["furia"],
    roles: ["haste_aggro"],
    keywords: ["furia"],
  },
  {
    triggers: ["unico", "unica"],
    variants: ["unico", "unica"],
    keywords: ["unico"],
  },
];

const EXPANSION_MAP = new Map<string, TokenExpansionRule>();
for (const rule of MYL_SPANISH_EXPANSIONS) {
  for (const trigger of rule.triggers) {
    EXPANSION_MAP.set(trigger, rule);
  }
}

export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function parseSearchTokens(query: string): string[] {
  const normalized = normalizeCardName(query);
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

  // Si hay varios tokens, descartar stopwords/artículos de relleno y letras sueltas (conservando dígitos)
  const filtered =
    unique.length > 1
      ? unique.filter((t) => /^\d+$/.test(t) || (t.length > 1 && !SPANISH_STOPWORDS.has(t)))
      : unique;

  return (filtered.length > 0 ? filtered : unique).slice(0, MAX_TOKENS);
}

export function expandSpanishMylToken(token: string): ExpandedSearchToken {
  const norm = normalizeCardName(token);
  const rule = EXPANSION_MAP.get(norm);
  if (!rule) {
    return {
      raw: norm,
      variants: norm ? [norm] : [],
      roles: [],
      keywords: [],
    };
  }

  const variants = Array.from(new Set([norm, ...rule.variants]));
  return {
    raw: norm,
    variants,
    roles: rule.roles ? [...rule.roles] : [],
    keywords: rule.keywords ? [...rule.keywords] : [],
  };
}

export function buildCardSearchSql(options: {
  q: string;
  searchIn?: CardSearchScope;
  pushParam: (val: unknown) => string;
}): string | null {
  const { q, pushParam } = options;
  const searchIn: CardSearchScope = options.searchIn ?? "all";
  const tokens = parseSearchTokens(q);
  if (tokens.length === 0) return null;

  const abilityExpr = `LOWER(unaccent(COALESCE(c.ability, '')))`;
  const targetExpr =
    searchIn === "name"
      ? "c.normalized_name"
      : searchIn === "ability"
        ? abilityExpr
        : "c.search_text";

  const tokenClauses: string[] = [];

  for (const token of tokens) {
    const expanded = expandSpanishMylToken(token);
    const orParts: string[] = [];

    // 1. Variantes morfológicas / prefijos ILIKE
    for (const variant of expanded.variants) {
      const pVariant = pushParam(`%${escapeLikePattern(variant)}%`);
      orParts.push(`${targetExpr} ILIKE ${pVariant} ESCAPE '\\'`);
    }

    // 2. Stemming automático de PostgreSQL en español (solo palabras alfabéticas >= 3 chars)
    if (token.length >= 3 && /[a-z]/.test(token)) {
      const pStem = pushParam(token);
      orParts.push(
        `to_tsvector('spanish', ${targetExpr}) @@ plainto_tsquery('spanish', ${pStem})`,
      );
    }

    // 3. Tolerancia a typos con pg_trgm word_similarity para palabras >= 5 caracteres
    if (token.length >= MIN_TRIGRAM_LENGTH && /[a-z]/.test(token)) {
      const pTrgm = pushParam(token);
      orParts.push(
        `word_similarity(${pTrgm}, ${targetExpr}) >= ${TRIGRAM_SIMILARITY_THRESHOLD}`,
      );
    }

    // 4. Roles semánticos y keywords del parser (cuando no estamos restringidos solo a nombre)
    if (searchIn !== "name") {
      for (const role of expanded.roles) {
        const pRole = pushParam(role);
        orParts.push(`(c.semantics->'roles' ? ${pRole})`);
      }
      for (const kw of expanded.keywords) {
        const pKw = pushParam(kw);
        orParts.push(`(c.semantics->'keywords' ? ${pKw})`);
      }
    }

    tokenClauses.push(`(${orParts.join(" OR ")})`);
  }

  return tokenClauses.join(" AND ");
}

/**
 * Construye el fragmento de ORDER BY por relevancia.
 * Debe llamarse DESPUÉS de ejecutar countSql para que sus parámetros
 * solo se agreguen al query de listado (listSql) y no rompan el bind de countSql.
 */
export function buildCardSearchOrderSql(options: {
  q: string;
  searchIn?: CardSearchScope;
  pushParam: (val: unknown) => string;
}): string {
  const { q, pushParam } = options;
  const searchIn: CardSearchScope = options.searchIn ?? "all";
  const tokens = parseSearchTokens(q);
  if (tokens.length === 0) return "";

  const abilityExpr = `LOWER(unaccent(COALESCE(c.ability, '')))`;
  const firstToken = tokens[0]!;
  const fullPhrase = normalizeCardName(q);
  const pFullPhrase = pushParam(`%${escapeLikePattern(fullPhrase)}%`);
  const firstExpanded = expandSpanishMylToken(firstToken);
  const pFirstToken = pushParam(`%${escapeLikePattern(firstExpanded.variants[0] ?? firstToken)}%`);

  if (searchIn === "name") {
    return `CASE
        WHEN c.normalized_name ILIKE ${pFullPhrase} ESCAPE '\\' THEN 0
        WHEN c.normalized_name ILIKE ${pFirstToken} ESCAPE '\\' THEN 1
        ELSE 2
      END ASC,`;
  }
  if (searchIn === "ability") {
    return `CASE
        WHEN ${abilityExpr} ILIKE ${pFullPhrase} ESCAPE '\\' THEN 0
        WHEN ${abilityExpr} ILIKE ${pFirstToken} ESCAPE '\\' THEN 1
        ELSE 2
      END ASC,`;
  }
  return `CASE
        WHEN c.normalized_name ILIKE ${pFullPhrase} ESCAPE '\\' THEN 0
        WHEN c.normalized_name ILIKE ${pFirstToken} ESCAPE '\\' THEN 1
        WHEN ${abilityExpr} ILIKE ${pFullPhrase} ESCAPE '\\' THEN 2
        WHEN ${abilityExpr} ILIKE ${pFirstToken} ESCAPE '\\' THEN 3
        ELSE 4
      END ASC,`;
}
