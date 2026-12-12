import type {
  CardDTO,
  CategoryBucket,
  CostBucket,
  DeckCardEntry,
  DeckStatsResult,
} from "../types/domain.js";

const GOLD_TYPE_ID = 5;
const GOLD_TYPE_SLUG = "oro";
const ALLY_TYPE_ID = 1;
const ALLY_TYPE_SLUG = "aliado";
const MAX_COST_BUCKET = 6;

function isGoldCard(card: CardDTO): boolean {
  return card.typeId === GOLD_TYPE_ID || card.typeSlug === GOLD_TYPE_SLUG;
}

function isAllyCard(card: CardDTO): boolean {
  return card.typeId === ALLY_TYPE_ID || card.typeSlug === ALLY_TYPE_SLUG;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function compareBuckets(a: CategoryBucket, b: CategoryBucket): number {
  if (a.count !== b.count) return b.count - a.count;
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return 0;
}

function buildBuckets(map: Map<string, { name: string; count: number }>, totalCards: number): CategoryBucket[] {
  const buckets: CategoryBucket[] = [];
  for (const [slug, value] of map) {
    buckets.push({
      slug,
      name: value.name,
      count: value.count,
      percentage: totalCards > 0 ? round((value.count / totalCards) * 100, 1) : 0,
    });
  }
  return buckets.sort(compareBuckets);
}

export function calculateDeckStats(entries: DeckCardEntry[]): DeckStatsResult {
  const activeEntries = entries.filter((entry) => entry.quantity > 0);

  let totalCards = 0;
  let goldCount = 0;
  let basicGoldCount = 0;
  let abilityGoldCount = 0;
  let costWeight = 0;
  let costSum = 0;
  let allyDamageWeight = 0;
  let allyDamageSum = 0;

  const uniqueNames = new Set<string>();
  const typeMap = new Map<string, { name: string; count: number }>();
  const raceMap = new Map<string, { name: string; count: number }>();
  const editionMap = new Map<string, { name: string; count: number }>();

  const costCurve: CostBucket[] = Array.from({ length: MAX_COST_BUCKET + 1 }, (_, cost) => ({
    cost,
    label: cost === MAX_COST_BUCKET ? "6+" : String(cost),
    count: 0,
  }));

  for (const entry of activeEntries) {
    const { card, quantity } = entry;
    totalCards += quantity;
    uniqueNames.add(card.normalizedName);

    const typeBucket = typeMap.get(card.typeSlug);
    if (typeBucket) {
      typeBucket.count += quantity;
    } else {
      typeMap.set(card.typeSlug, { name: card.typeName, count: quantity });
    }

    if (card.raceId !== 0 && card.raceSlug !== "noraza") {
      const raceBucket = raceMap.get(card.raceSlug);
      if (raceBucket) {
        raceBucket.count += quantity;
      } else {
        raceMap.set(card.raceSlug, { name: card.raceName, count: quantity });
      }
    }

    const editionBucket = editionMap.get(card.editionSlug);
    if (editionBucket) {
      editionBucket.count += quantity;
    } else {
      editionMap.set(card.editionSlug, { name: card.editionTitle, count: quantity });
    }

    if (isGoldCard(card)) {
      goldCount += quantity;
      if (card.isBasicGold === true) {
        basicGoldCount += quantity;
      } else if (card.isBasicGold === false) {
        abilityGoldCount += quantity;
      }
      continue;
    }

    if (card.cost !== null && card.cost >= 0) {
      costWeight += quantity;
      costSum += card.cost * quantity;
      const bucketIndex = Math.min(Math.floor(card.cost), MAX_COST_BUCKET);
      costCurve[bucketIndex]!.count += quantity;
    }

    if (isAllyCard(card) && card.damage !== null) {
      allyDamageWeight += quantity;
      allyDamageSum += card.damage * quantity;
    }
  }

  return {
    totalCards,
    uniqueCards: uniqueNames.size,
    goldCount,
    basicGoldCount,
    abilityGoldCount,
    nonGoldCount: totalCards - goldCount,
    averageCost: costWeight > 0 ? round(costSum / costWeight, 2) : 0,
    averageAllyDamage: allyDamageWeight > 0 ? round(allyDamageSum / allyDamageWeight, 2) : 0,
    costCurve,
    byType: buildBuckets(typeMap, totalCards),
    byRace: buildBuckets(raceMap, totalCards),
    byEdition: buildBuckets(editionMap, totalCards),
  };
}
