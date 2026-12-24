import crypto from "node:crypto";
import { cleanText, normalizeCardName } from "../domain/cardClassifier.js";
import type { resolveCardSemanticsWithCache } from "../domain/cardSemanticsCache.js";
import type { PrimerBloqueRaceSlug } from "../data/kitRacial2026.js";
import type { BanStatus, PrimerBloqueEditionSlug } from "../types/domain.js";
import { normalizeBanlistKey } from "./banlistService.js";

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

export interface CanonicalCardRecord extends CanonicalVariantOwner {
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
  powerScore?: number;
}

export function isPlaceholderAbility(ability: string): boolean {
  const clean = cleanText(ability);
  if (!clean) return true;
  if (/recordar\s+errata/i.test(clean)) return true;
  if (/^(pendiente|sin texto|todo|nan)$/i.test(clean)) return true;
  return false;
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

export function mergeSubtypes(existing: string, incoming: string): string {
  const set = new Set<string>();
  for (const raw of `${existing},${incoming}`.split(",")) {
    const clean = raw.trim();
    if (clean) set.add(clean);
  }
  return [...set].join(",");
}
