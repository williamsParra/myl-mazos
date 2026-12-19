import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { decodeHtmlText, normalizeBanlistKey } from "./banlistService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_SNAPSHOTS_DIR = path.resolve(__dirname, "../../data/snapshots");
const BLOG_MEDIA_API_URL = "https://blog.myl.cl/wp-json/wp/v2/media";
const INITIAL_MEDIA_DATE = "2024-01-01T00:00:00";
const MEDIA_FIELDS = "id,date,post,title,source_url,media_details";
const BLOG_POSTS_API_URL = "https://blog.myl.cl/wp-json/wp/v2/posts";
const MAX_PAGE_CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 15_000;

// Categorías oficiales de WordPress en blog.myl.cl
const PRIMER_BLOQUE_CATEGORY_IDS = new Set([728, 767, 871, 771, 770, 777]);
const NON_PRIMER_BLOQUE_CATEGORY_IDS = new Set([764, 868, 861, 739, 870, 614, 869, 615]);
const NON_PB_SLUG_OR_TITLE_REGEX =
  /\b(?:imperio|furia\s+extendido|bloque\s+furia|primera\s+era|segundo\s+bloque|sengoku|vigilantes|pe\s*202\d|fx\s*202\d)\b/i;
const PB_SLUG_OR_TITLE_REGEX =
  /\b(?:primer\s+bloque|pb|pbx|lpb|shogun|espada\s+sagrada|helenica|hijos\s+de\s+daana|dominios\s+de\s+ra)\b/i;
const OLD_ERA_SUFFIX_REGEX = /(?:^|[\s_-])old(?:\.[a-z]+)?$/i;

const NON_CARD_MEDIA_REGEX =
  /\b(?:banner|logo|header|portada|playmat|caja|display|sobre|kit)\b/i;
const PRINTING_SUFFIX_REGEX =
  /\s+(?:nacional(?:\s+pb)?|legendaria|shogun(?:\s+[345])?|onna\s+musha|promo|rework|sp|full\s+art|buy\s+a\s+box|torneo|old|pb|l|putrid[oa]|anime|halloween|\d{1,2})$/i;

export interface BlogAltArtRecord {
  mediaId: number;
  banlistKey: string;
  imageUrl: string;
  printingLabel: string;
  isRework: boolean;
  publishedAt: string;
  rawTitle: string;
}

export interface BlogAltArtSnapshot {
  syncedAt: string;
  latestMediaDate: string;
  items: BlogAltArtRecord[];
}

export interface LoadBlogAltArtsOptions {
  canonicalKeys: ReadonlySet<string>;
  preferSnapshot?: boolean;
  snapshotsDir?: string;
}

const blogAltArtRecordSchema = z.object({
  mediaId: z.number(),
  banlistKey: z.string().min(1),
  imageUrl: z.string().min(1),
  printingLabel: z.string().min(1),
  isRework: z.boolean(),
  publishedAt: z.string().min(1),
  rawTitle: z.string(),
});

const blogAltArtSnapshotSchema = z.object({
  syncedAt: z.string().min(1),
  latestMediaDate: z.string().min(1),
  items: z.array(blogAltArtRecordSchema),
});

const blogMediaSchema = z.object({
  id: z.number(),
  date: z.string().min(1),
  post: z.number().int().nonnegative().optional(),
  title: z.union([z.string(), z.object({ rendered: z.string() })]),
  source_url: z.string().min(1),
  media_details: z
    .object({
      width: z.number().optional(),
      height: z.number().optional(),
    })
    .nullish(),
});

const blogPostMetaSchema = z.object({
  id: z.number(),
  slug: z.string().default(""),
  title: z.union([z.string(), z.object({ rendered: z.string() })]).optional(),
  categories: z.array(z.number()).default([]),
});

type BlogPostMeta = z.infer<typeof blogPostMetaSchema>;

export function isPrimerBloqueBlogPost(
  post: { categories: number[]; slug: string; title?: string },
  mediaTitle: string,
): boolean {
  const combinedText = normalizeBanlistKey(
    `${post.slug} ${decodeHtmlText(post.title ?? "")} ${decodeHtmlText(mediaTitle)}`.replace(/[-_]+/g, " "),
  );
  const hasNonPbCat = post.categories.some((id) => NON_PRIMER_BLOQUE_CATEGORY_IDS.has(id));
  const hasNonPbText = NON_PB_SLUG_OR_TITLE_REGEX.test(combinedText);
  if (hasNonPbCat || hasNonPbText) {
    return false;
  }
  const hasPbCat = post.categories.some((id) => PRIMER_BLOQUE_CATEGORY_IDS.has(id));
  if (hasPbCat) return true;
  return PB_SLUG_OR_TITLE_REGEX.test(combinedText);
}

type BlogMedia = z.infer<typeof blogMediaSchema>;

interface BlogMediaPage {
  items: BlogMedia[];
  totalPages: number;
}

function hasPngOrWebpExtension(sourceUrl: string): boolean {
  return /\.(?:png|webp)(?:[?#].*)?$/i.test(sourceUrl.trim());
}

export function isCardAspectRatio(
  width?: number,
  height?: number,
  sourceUrl?: string,
): boolean {
  if (width === undefined && height === undefined) {
    return sourceUrl !== undefined && hasPngOrWebpExtension(sourceUrl);
  }
  if (
    width === undefined ||
    height === undefined ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return false;
  }
  const ratio = height / width;
  // Todas las cartas físicas/digitales oficiales de MyL tienen proporción ~63x88 (1.396–1.434).
  // Este rango estricto descarta ilustraciones sueltas 3:4 (1.33), 4:5 (1.25) y 2:3 (1.50).
  return ratio >= 1.385 && ratio <= 1.455;
}

function mediaFileStem(sourceUrl: string): string {
  const withoutQuery = sourceUrl.split(/[?#]/, 1)[0] ?? "";
  const fileName = withoutQuery.slice(withoutQuery.lastIndexOf("/") + 1);
  let decoded = fileName;
  try {
    decoded = decodeURIComponent(fileName);
  } catch {
    // Conservar el nombre original si contiene secuencias de escape inválidas.
  }
  return decoded.replace(/\.[a-z0-9]+$/i, "");
}

function cleanMediaCandidate(rawCandidate: string): string {
  const withoutExtension = decodeHtmlText(rawCandidate).replace(/\.[a-z0-9]+$/i, "");
  const withoutPrefix = withoutExtension.replace(
    /^\s*(?:\d+|lpb\s*\d+\s*[-_]\s*\d+)(?:[\s_.:-]+|$)/i,
    "",
  );
  const withoutCopyNumber = withoutPrefix.replace(/(?:\s*[-_]\s*)[12]\s*$/, "");
  const withSpaces = withoutCopyNumber.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  let candidate = normalizeBanlistKey(withSpaces);

  while (PRINTING_SUFFIX_REGEX.test(candidate)) {
    candidate = candidate.replace(PRINTING_SUFFIX_REGEX, "").trim();
  }
  return candidate;
}

export function matchBlogMediaToCanonicalKey(
  rawTitle: string,
  sourceUrl: string,
  canonicalKeys: ReadonlySet<string>,
): string | null {
  const fileStem = mediaFileStem(sourceUrl);
  if (OLD_ERA_SUFFIX_REGEX.test(decodeHtmlText(rawTitle).trim()) || OLD_ERA_SUFFIX_REGEX.test(fileStem)) {
    return null;
  }
  const mediaText = normalizeBanlistKey(
    `${decodeHtmlText(rawTitle)} ${fileStem}`.replace(/_+/g, " "),
  );
  if (NON_CARD_MEDIA_REGEX.test(mediaText)) return null;

  for (const rawCandidate of [rawTitle, fileStem]) {
    const candidate = cleanMediaCandidate(rawCandidate);
    if (candidate && canonicalKeys.has(candidate)) return candidate;
  }
  return null;
}

export function inferBlogPrintingLabel(
  rawTitle: string,
  sourceUrl: string,
  publishedAt: string,
): { printingLabel: string; isRework: boolean } {
  const text = normalizeBanlistKey(
    `${decodeHtmlText(rawTitle)} ${mediaFileStem(sourceUrl)}`.replace(/_+/g, " "),
  );
  const mentionsShogun = /\bshogun\b/.test(text);
  const mentions2026 = /\b2026\b/.test(text);
  const isMay2026WithShogunOr03 =
    publishedAt.startsWith("2026-05") &&
    (mentionsShogun || /(?:^|\s)03(?:\s|$)/.test(text));
  const isRework = /\brework\b/.test(text);

  let printingLabel: string;
  if ((mentionsShogun && mentions2026) || isMay2026WithShogunOr03) {
    printingLabel = "Shogun 5 (Onna-Musha)";
  } else if (mentionsShogun) {
    printingLabel = "Shogun";
  } else if (/\bnacional\b/.test(text)) {
    printingLabel = "Promo Nacional PB";
  } else if (/\blegendaria\b/.test(text)) {
    printingLabel = "Versión Legendaria";
  } else if (isRework) {
    printingLabel = "Rework Oficial";
  } else {
    printingLabel = `Promo Oficial PB (${publishedAt.slice(0, 7)})`;
  }

  return { printingLabel, isRework };
}

async function readSnapshot(snapshotPath: string): Promise<BlogAltArtSnapshot | null> {
  try {
    const raw = JSON.parse(await fs.readFile(snapshotPath, "utf8")) as unknown;
    return blogAltArtSnapshotSchema.parse(raw);
  } catch {
    return null;
  }
}

async function writeSnapshotAtomic(
  snapshotPath: string,
  snapshot: BlogAltArtSnapshot,
): Promise<void> {
  await fs.mkdir(path.dirname(snapshotPath), { recursive: true });
  const temporaryPath = `${snapshotPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporaryPath, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(temporaryPath, snapshotPath);
}

async function fetchMediaPage(after: string, page: number): Promise<BlogMediaPage> {
  const url = new URL(BLOG_MEDIA_API_URL);
  url.searchParams.set("media_type", "image");
  url.searchParams.set("per_page", "100");
  url.searchParams.set("_fields", MEDIA_FIELDS);
  url.searchParams.set("after", after);
  url.searchParams.set("page", String(page));

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "User-Agent": "myl-deckbuilder/3.0 (personal Primer Bloque TAR deckbuilder)",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al consultar medios del blog (página ${page})`);
  }

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error(`Respuesta inválida de medios del blog (página ${page})`);
  }
  const items = payload.flatMap((value) => {
    const parsed = blogMediaSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
  const parsedTotalPages = Number.parseInt(response.headers.get("x-wp-totalpages") ?? "1", 10);
  const totalPages =
    Number.isFinite(parsedTotalPages) && parsedTotalPages > 0 ? parsedTotalPages : 1;
  return { items, totalPages };
}

async function fetchAllMediaPages(after: string): Promise<BlogMedia[]> {
  const firstPage = await fetchMediaPage(after, 1);
  if (firstPage.totalPages === 1) return firstPage.items;

  const remainingPages: BlogMedia[][] = Array.from(
    { length: firstPage.totalPages - 1 },
    () => [],
  );
  let nextPage = 2;
  const worker = async (): Promise<void> => {
    while (nextPage <= firstPage.totalPages) {
      const page = nextPage++;
      const result = await fetchMediaPage(after, page);
      remainingPages[page - 2] = result.items;
    }
  };
  const workerCount = Math.min(MAX_PAGE_CONCURRENCY, firstPage.totalPages - 1);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return [firstPage.items, ...remainingPages].flat();
}

function latestDate(current: string, candidate: string): string {
  const candidateTime = Date.parse(candidate);
  if (!Number.isFinite(candidateTime)) return current;
  const currentTime = Date.parse(current);
  return !Number.isFinite(currentTime) || candidateTime > currentTime ? candidate : current;
}

async function fetchPostsMetaByIds(postIds: number[]): Promise<Map<number, BlogPostMeta>> {
  const uniqueIds = [...new Set(postIds.filter((id) => id > 0))];
  const map = new Map<number, BlogPostMeta>();
  if (uniqueIds.length === 0) return map;

  for (let i = 0; i < uniqueIds.length; i += 80) {
    const chunk = uniqueIds.slice(i, i + 80);
    const url = new URL(BLOG_POSTS_API_URL);
    url.searchParams.set("per_page", "100");
    url.searchParams.set("include", chunk.join(","));
    url.searchParams.set("_fields", "id,slug,title,categories");

    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "myl-deckbuilder/3.0 (personal Primer Bloque TAR deckbuilder)",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) continue;

    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) continue;
    for (const item of payload) {
      const parsed = blogPostMetaSchema.safeParse(item);
      if (parsed.success) {
        map.set(parsed.data.id, parsed.data);
      }
    }
  }
  return map;
}

export async function loadBlogAltArts({
  canonicalKeys,
  preferSnapshot = false,
  snapshotsDir = DEFAULT_SNAPSHOTS_DIR,
}: LoadBlogAltArtsOptions): Promise<BlogAltArtRecord[]> {
  const snapshotPath = path.join(snapshotsDir, "blog-alt-arts.json");
  const previousSnapshot = await readSnapshot(snapshotPath);
  if (preferSnapshot) return previousSnapshot?.items ?? [];

  const after = previousSnapshot?.latestMediaDate ?? INITIAL_MEDIA_DATE;
  try {
    const mediaItems = await fetchAllMediaPages(after);
    const recordsByImageUrl = new Map<string, BlogAltArtRecord>(
      previousSnapshot?.items.map((item) => [item.imageUrl, item] as const) ?? [],
    );
    let latestMediaDate = after;

    const candidates: Array<{
      media: BlogMedia;
      imageUrl: string;
      rawTitle: string;
      banlistKey: string;
    }> = [];

    for (const media of mediaItems) {
      latestMediaDate = latestDate(latestMediaDate, media.date);
      const imageUrl = media.source_url.trim();
      const width = media.media_details?.width;
      const height = media.media_details?.height;
      if (!isCardAspectRatio(width, height, imageUrl)) continue;

      const rawTitle = decodeHtmlText(
        typeof media.title === "string" ? media.title : media.title.rendered,
      );
      const banlistKey = matchBlogMediaToCanonicalKey(rawTitle, imageUrl, canonicalKeys);
      if (!banlistKey) continue;
      candidates.push({ media, imageUrl, rawTitle, banlistKey });
    }

    const postIds = candidates
      .map((c) => c.media.post ?? 0)
      .filter((id) => id > 0);
    const postMetaMap =
      postIds.length > 0
        ? await fetchPostsMetaByIds(postIds).catch(() => new Map<number, BlogPostMeta>())
        : new Map<number, BlogPostMeta>();

    for (const { media, imageUrl, rawTitle, banlistKey } of candidates) {
      const postId = media.post ?? 0;
      if (postId > 0) {
        const postMeta = postMetaMap.get(postId);
        if (postMeta) {
          const postTitle =
            typeof postMeta.title === "string"
              ? postMeta.title
              : (postMeta.title?.rendered ?? "");
          if (
            !isPrimerBloqueBlogPost(
              { categories: postMeta.categories, slug: postMeta.slug, title: postTitle },
              rawTitle,
            )
          ) {
            continue;
          }
        }
      } else if (postIds.length > 0 && !PB_SLUG_OR_TITLE_REGEX.test(`${rawTitle} ${imageUrl}`)) {
        // Si los medios del blog traen post IDs y este medio suelto no tiene post ni señal PB, omitirlo
        continue;
      }

      const { printingLabel, isRework } = inferBlogPrintingLabel(
        rawTitle,
        imageUrl,
        media.date,
      );
      recordsByImageUrl.set(imageUrl, {
        mediaId: media.id,
        banlistKey,
        imageUrl,
        printingLabel,
        isRework,
        publishedAt: media.date,
        rawTitle,
      });
    }

    const items = [...recordsByImageUrl.values()];
    await writeSnapshotAtomic(snapshotPath, {
      syncedAt: new Date().toISOString(),
      latestMediaDate,
      items,
    });
    return items;
  } catch (error) {
    console.warn(
      `[blog-alt-art] No se pudieron sincronizar los medios (${error instanceof Error ? error.message : String(error)}); usando snapshot local.`,
    );
    return previousSnapshot?.items ?? [];
  }
}
