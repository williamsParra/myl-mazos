import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { pool } from "../db/pool.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOTS_DIR = path.resolve(__dirname, "../../data/snapshots");
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public");
const HASH_CACHE_PATH = path.join(SNAPSHOTS_DIR, "art-hashes-v2.json");

export function isOfficialCardDimensions(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  const ratio = height / width;
  return ratio >= 1.385 && ratio <= 1.455;
}

export interface VariantForDedupe {
  id: number;
  cardId: number;
  source: string;
  printingLabel: string;
  imageUrl: string;
  isRework: boolean;
  isDefault: boolean;
  cost: number | null;
  damage: number | null;
  ability: string;
  artDHash: string | null;
}

export interface VisualDedupeDecision {
  keepId: number;
  duplicateIds: number[];
  mergedPrintings: string[];
}

export interface VisualDedupeReport {
  dryRun: boolean;
  maxHamming: number;
  multiArtCardsChecked: number;
  variantsChecked: number;
  hashesComputedNow: number;
  hashesFromCache: number;
  failedDownloads: number;
  duplicatesDetected: number;
  visibleVariantsAfter: number;
  samples: Array<{
    cardName: string;
    keptLabel: string;
    droppedLabels: string[];
  }>;
}

export function normalizeAbilitySignature(
  cost: number | null,
  damage: number | null,
  ability: string,
): string {
  const cleanAb = ability
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${cost ?? ""}|${damage ?? ""}|${cleanAb}`;
}

async function computeDHashFromRaw(pipeline: ReturnType<typeof sharp>): Promise<string> {
  const raw = await pipeline
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer();

  let bits = 0n;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const leftPx = raw[row * 9 + col] ?? 0;
      const rightPx = raw[row * 9 + col + 1] ?? 0;
      bits = (bits << 1n) | (leftPx < rightPx ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

/**
 * Calcula un hash perceptual dual determinista:
 * - Parte 1 (16 hex): dHash de la zona de ilustración (x: 10%..90%, y: 12%..55%)
 * - Parte 2 (16 hex): dHash de la carta completa (detecta diferencias de marco, Full Art / Legendaria)
 * Formato: "<artHash>:<fullHash>"
 */
export async function computeArtDHash(imageBuffer: Buffer): Promise<string> {
  const meta = await sharp(imageBuffer, { failOn: "none" }).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;

  let artPipeline = sharp(imageBuffer, { failOn: "none" });
  if (width >= 40 && height >= 40) {
    const left = Math.round(width * 0.1);
    const top = Math.round(height * 0.12);
    const cropW = Math.max(9, Math.min(width - left, Math.round(width * 0.8)));
    const cropH = Math.max(8, Math.min(height - top, Math.round(height * 0.43)));
    artPipeline = artPipeline.extract({ left, top, width: cropW, height: cropH });
  }

  const [artHash, fullHash] = await Promise.all([
    computeDHashFromRaw(artPipeline),
    computeDHashFromRaw(sharp(imageBuffer, { failOn: "none" })),
  ]);

  return `${artHash}:${fullHash}`;
}

export function hammingDistanceHex64(hexA: string, hexB: string): number {
  const partA = hexA.split(":")[0] ?? "";
  const partB = hexB.split(":")[0] ?? "";
  if (partA.length !== 16 || partB.length !== 16) return 64;
  let xor = BigInt(`0x${partA}`) ^ BigInt(`0x${partB}`);
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

export function areVisualHashesDuplicate(
  hashA: string,
  hashB: string,
  maxArtHamming = 4,
  maxFullHamming = 6,
): boolean {
  const [artA = "", fullA] = hashA.split(":");
  const [artB = "", fullB] = hashB.split(":");
  if (hammingDistanceHex64(artA, artB) > maxArtHamming) return false;
  if (fullA && fullB) {
    return hammingDistanceHex64(fullA, fullB) <= maxFullHamming;
  }
  return true;
}

export function sourceQualityRank(v: Pick<VariantForDedupe, "source" | "isDefault" | "isRework">): number {
  let score = 0;
  if (v.isDefault) score += 100;
  if (v.isRework) score += 20;
  if (v.source.includes("kits-2026") || v.source.includes("crpb26")) score += 18;
  else if (v.source.startsWith("blog-myl")) score += 15;
  else if (v.source.includes("lpb4")) score += 12;
  else if (v.source.startsWith("elmeta")) score += 10;
  else if (v.source.startsWith("reiko")) score += 5;
  return score;
}

/**
 * Agrupa variantes de una misma carta que son visualmente idénticas (Hamming <= maxHamming)
 * y tienen la misma mecánica (para nunca ocultar una diferencia Clásica vs Rework).
 */
export function decideVisualDuplicatesForCard(
  variants: VariantForDedupe[],
  maxHamming = 4,
): VisualDedupeDecision[] {
  const ordered = [...variants].sort(
    (a, b) => sourceQualityRank(b) - sourceQualityRank(a) || a.id - b.id,
  );

  const clusters: Array<{
    keeper: VariantForDedupe;
    sig: string;
    duplicates: VariantForDedupe[];
  }> = [];

  for (const variant of ordered) {
    const sig = normalizeAbilitySignature(variant.cost, variant.damage, variant.ability);
    const hasEmptyAbility = variant.ability.trim().length === 0;

    let matchedCluster: (typeof clusters)[number] | undefined;
    if (variant.artDHash) {
      for (const cluster of clusters) {
        if (!cluster.keeper.artDHash) continue;
        if (!areVisualHashesDuplicate(variant.artDHash, cluster.keeper.artDHash, maxHamming, maxHamming + 2)) {
          continue;
        }

        // Fusiona si tienen la misma mecánica o si la variante duplicada venía sin texto
        // (por ejemplo, ciertas entradas de lpb_4.0 sin texto pero con el mismo arte)
        const sameMechanics =
          sig === cluster.sig ||
          (hasEmptyAbility && variant.isRework === cluster.keeper.isRework);
        if (sameMechanics) {
          matchedCluster = cluster;
          break;
        }
      }
    }

    if (matchedCluster) {
      matchedCluster.duplicates.push(variant);
    } else {
      clusters.push({ keeper: variant, sig, duplicates: [] });
    }
  }

  return clusters.map((c) => ({
    keepId: c.keeper.id,
    duplicateIds: c.duplicates.map((d) => d.id),
    mergedPrintings: Array.from(new Set(c.duplicates.map((d) => d.printingLabel).filter(Boolean))),
  }));
}

async function readHashCache(): Promise<Record<string, string>> {
  try {
    const raw = await fs.readFile(HASH_CACHE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeHashCache(cache: Record<string, string>): Promise<void> {
  await fs.mkdir(SNAPSHOTS_DIR, { recursive: true });
  await fs.writeFile(HASH_CACHE_PATH, JSON.stringify(cache, null, 2), "utf8");
}

async function fetchImageBuffer(imageUrl: string, timeoutMs = 12_000): Promise<Buffer | null> {
  if (imageUrl.startsWith("/assets/")) {
    try {
      const localPath = path.join(PUBLIC_ASSETS_DIR, imageUrl);
      return await fs.readFile(localPath);
    } catch {
      return null;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(imageUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "myl-deckbuilder-dedupe/1.0" },
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function runVisualArtDedupe(options?: {
  dryRun?: boolean;
  maxHamming?: number;
  concurrency?: number;
}): Promise<VisualDedupeReport> {
  const dryRun = options?.dryRun ?? false;
  const maxHamming = options?.maxHamming ?? 4;
  const concurrency = Math.max(1, Math.min(20, options?.concurrency ?? 12));

  const res = await pool.query<{
    id: number;
    card_id: number;
    card_name: string;
    source: string;
    printing_label: string;
    image_url: string;
    is_rework: boolean;
    is_default: boolean;
    cost: number | null;
    damage: number | null;
    ability: string;
    art_dhash: string | null;
  }>(
    `SELECT v.id, v.card_id, c.name AS card_name, v.source, v.printing_label,
            v.image_url, v.is_rework, v.is_default, v.cost, v.damage, v.ability, v.art_dhash
     FROM card_variants v
     JOIN cards c ON c.id = v.card_id
     WHERE v.card_id IN (
       SELECT card_id FROM card_variants GROUP BY card_id HAVING COUNT(*) >= 2
     )
     ORDER BY v.card_id ASC, v.id ASC`,
  );

  const cache = await readHashCache();
  let hashesComputedNow = 0;
  let hashesFromCache = 0;
  let failedDownloads = 0;

  // Identificar URLs únicas que necesitan hash dual ("artHash:fullHash")
  const urlsToHash = new Set<string>();
  const nonCardUrls = new Set<string>();
  for (const row of res.rows) {
    const known =
      (row.art_dhash && row.art_dhash.includes(":") ? row.art_dhash : null) ||
      (cache[row.image_url] && cache[row.image_url]!.includes(":") ? cache[row.image_url] : null);
    if (known) {
      if (known === "NON_CARD") {
        nonCardUrls.add(row.image_url);
      } else {
        cache[row.image_url] = known;
      }
      hashesFromCache++;
    } else {
      urlsToHash.add(row.image_url);
    }
  }

  const queue = [...urlsToHash];
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor++;
      const url = queue[idx]!;
      const buf = await fetchImageBuffer(url);
      if (!buf) {
        failedDownloads++;
        continue;
      }
      try {
        const meta = await sharp(buf, { failOn: "none" }).metadata();
        const isOfficialRatio = isOfficialCardDimensions(meta.width ?? 0, meta.height ?? 0);
        if (!isOfficialRatio && url.includes("blog.myl.cl")) {
          // Ilustración suelta sin marco de carta (ej. 3:4 547x730): marcar como no-carta
          cache[url] = "NON_CARD:0";
          nonCardUrls.add(url);
          hashesComputedNow++;
          continue;
        }
        const hash = await computeArtDHash(buf);
        cache[url] = hash;
        hashesComputedNow++;
      } catch {
        failedDownloads++;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, () => worker()));

  if (hashesComputedNow > 0) {
    await writeHashCache(cache);
  }

  // Agrupar variantes por carta
  const byCard = new Map<number, { name: string; variants: VariantForDedupe[] }>();
  for (const row of res.rows) {
    const entry = byCard.get(row.card_id) ?? { name: row.card_name, variants: [] };
    entry.variants.push({
      id: row.id,
      cardId: row.card_id,
      source: row.source,
      printingLabel: row.printing_label,
      imageUrl: row.image_url,
      isRework: row.is_rework,
      isDefault: row.is_default,
      cost: row.cost,
      damage: row.damage,
      ability: row.ability,
      artDHash: cache[row.image_url] ?? row.art_dhash ?? null,
    });
    byCard.set(row.card_id, entry);
  }

  let duplicatesDetected = 0;
  const samples: VisualDedupeReport["samples"] = [];
  const allUpdates: Array<{
    id: number;
    artDHash: string | null;
    isDuplicate: boolean;
    mergedPrintings: string[];
  }> = [];

  for (const { name, variants } of byCard.values()) {
    const validCards: VariantForDedupe[] = [];
    for (const v of variants) {
      if (nonCardUrls.has(v.imageUrl) || v.artDHash?.startsWith("NON_CARD")) {
        duplicatesDetected++;
        allUpdates.push({
          id: v.id,
          artDHash: "NON_CARD:0",
          isDuplicate: true,
          mergedPrintings: [],
        });
      } else {
        validCards.push(v);
      }
    }

    const decisions = decideVisualDuplicatesForCard(validCards, maxHamming);
    const byId = new Map(validCards.map((v) => [v.id, v]));

    for (const d of decisions) {
      const keeper = byId.get(d.keepId)!;
      allUpdates.push({
        id: keeper.id,
        artDHash: keeper.artDHash,
        isDuplicate: false,
        mergedPrintings: d.mergedPrintings,
      });

      if (d.duplicateIds.length > 0) {
        duplicatesDetected += d.duplicateIds.length;
        if (samples.length < 15) {
          samples.push({
            cardName: name,
            keptLabel: keeper.printingLabel,
            droppedLabels: d.duplicateIds.map((id) => byId.get(id)?.printingLabel ?? String(id)),
          });
        }
        for (const dupId of d.duplicateIds) {
          const dup = byId.get(dupId)!;
          allUpdates.push({
            id: dup.id,
            artDHash: dup.artDHash,
            isDuplicate: true,
            mergedPrintings: [],
          });
        }
      }
    }
  }

  if (!dryRun && allUpdates.length > 0) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const u of allUpdates) {
        await client.query(
          `UPDATE card_variants
           SET art_dhash = COALESCE($2, art_dhash),
               is_visual_duplicate = $3,
               merged_printings = $4::text[],
               updated_at = NOW()
           WHERE id = $1`,
          [u.id, u.artDHash, u.isDuplicate, u.mergedPrintings],
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    dryRun,
    maxHamming,
    multiArtCardsChecked: byCard.size,
    variantsChecked: res.rows.length,
    hashesComputedNow,
    hashesFromCache,
    failedDownloads,
    duplicatesDetected,
    visibleVariantsAfter: res.rows.length - duplicatesDetected,
    samples,
  };
}
