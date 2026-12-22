import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { normalizeBanlistKey } from "../src/services/banlistService.js";
import {
  inferBlogPrintingLabel,
  isCardAspectRatio,
  isPrimerBloqueBlogPost,
  loadBlogAltArts,
  matchBlogMediaToCanonicalKey,
  type BlogAltArtSnapshot,
} from "../src/services/blogAltArtService.js";

const canonicalKeys = new Set([
  normalizeBanlistKey("Vínculo del Aullido"),
  normalizeBanlistKey("Minotauro de Cártago"),
]);

function buildSnapshot(): BlogAltArtSnapshot {
  return {
    syncedAt: "2026-04-01T10:00:00.000Z",
    latestMediaDate: "2026-04-01T09:00:00",
    items: [
      {
        mediaId: 300,
        banlistKey: normalizeBanlistKey("Vínculo del Aullido"),
        imageUrl: "https://blog.myl.cl/wp-content/uploads/vinculo-previo.webp",
        printingLabel: "Promo Oficial PB (2026-04)",
        isRework: false,
        publishedAt: "2026-04-01T09:00:00",
        rawTitle: "Vinculo del Aullido promo",
      },
    ],
  };
}

async function saveSnapshot(dir: string, snapshot: BlogAltArtSnapshot): Promise<void> {
  await fs.writeFile(
    path.join(dir, "blog-alt-arts.json"),
    JSON.stringify(snapshot, null, 2),
    "utf8",
  );
}

test("matchBlogMediaToCanonicalKey limpia numeración y sufijos oficiales", () => {
  const vinculoKey = normalizeBanlistKey("Vínculo del Aullido");
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "357 Vinculo del Aullido_Legendaria",
      "https://blog.myl.cl/wp-content/uploads/357-vinculo_legendaria.webp",
      canonicalKeys,
    ),
    vinculoKey,
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "03 Vinculo del Aullido",
      "https://blog.myl.cl/wp-content/uploads/03-vinculo.webp",
      canonicalKeys,
    ),
    vinculoKey,
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "Vinculo del Aullido Nacional PB",
      "https://blog.myl.cl/wp-content/uploads/vinculo-nacional-pb.webp",
      canonicalKeys,
    ),
    vinculoKey,
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "Minotauro de Cártago shogun",
      "https://blog.myl.cl/wp-content/uploads/minotauro-shogun.webp",
      canonicalKeys,
    ),
    normalizeBanlistKey("Minotauro de Cártago"),
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "LPB4-123 Vinculo del Aullido full art-2",
      "https://blog.myl.cl/wp-content/uploads/vinculo-full-art-2.webp",
      canonicalKeys,
    ),
    vinculoKey,
  );
});

test("matchBlogMediaToCanonicalKey rechaza banners, logos y playmats", () => {
  const keysWithBanner = new Set([...canonicalKeys, "banner"]);
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "banner",
      "https://blog.myl.cl/wp-content/uploads/banner.webp",
      keysWithBanner,
    ),
    null,
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "Vinculo del Aullido",
      "https://blog.myl.cl/wp-content/uploads/logo_vinculo.webp",
      canonicalKeys,
    ),
    null,
  );
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "Vinculo del Aullido",
      "https://blog.myl.cl/wp-content/uploads/playmat-vinculo.webp",
      canonicalKeys,
    ),
    null,
  );
});

test("isCardAspectRatio valida proporciones exactas de carta MyL y rechaza ilustraciones sueltas 3:4", () => {
  assert.equal(isCardAspectRatio(709, 1016), true); // carta oficial MyL (r=1.433)
  assert.equal(isCardAspectRatio(540, 754), true); // carta clásica/PB (r=1.396)
  assert.equal(isCardAspectRatio(547, 730), false); // ilustración suelta 3:4 (Morgana-shogun, r=1.335)
  assert.equal(isCardAspectRatio(500, 500), false);
  assert.equal(isCardAspectRatio(500, 900), false);
  assert.equal(isCardAspectRatio(0, 700, "https://example.test/carta.webp"), false);
  assert.equal(
    isCardAspectRatio(undefined, undefined, "https://example.test/carta.PNG"),
    true,
  );
  assert.equal(
    isCardAspectRatio(undefined, undefined, "https://example.test/carta.webp?size=full"),
    true,
  );
  assert.equal(
    isCardAspectRatio(undefined, undefined, "https://example.test/carta.jpg"),
    false,
  );
  assert.equal(isCardAspectRatio(), false);
});

test("isPrimerBloqueBlogPost rechaza Imperio, Furia, Primera Era y acepta Primer Bloque", () => {
  // Imperio (Morgana-09)
  assert.equal(
    isPrimerBloqueBlogPost(
      {
        categories: [764, 868],
        slug: "primer-vistazo-nuevas-mecanicas-demonios-y-titanes-para-la-raza-sombra",
        title: "Primer Vistazo: Demonios y Titanes",
      },
      "Morgana 09",
    ),
    false,
  );
  // Primera Era (Lootbox Primera Era 2026)
  assert.equal(
    isPrimerBloqueBlogPost(
      {
        categories: [614],
        slug: "lootbox-primera-era-2026",
        title: "Lootbox Primera Era 2026",
      },
      "01 Dragón de Magma",
    ),
    false,
  );
  // Sengoku (Imperio por slug)
  assert.equal(
    isPrimerBloqueBlogPost(
      { categories: [860], slug: "sengoku", title: "Sengoku" },
      "189 Santo Grial",
    ),
    false,
  );
  // Primer Bloque válido por categoría oficial (728 / 767 / 871)
  assert.equal(
    isPrimerBloqueBlogPost(
      {
        categories: [728, 767],
        slug: "novedades-primer-bloque-noviembre-2026",
        title: "Novedades Primer Bloque",
      },
      "357 Vinculo del Aullido_Legendaria",
    ),
    true,
  );
  // Rechaza sufijo -old (comparativas Primera Era)
  assert.equal(
    matchBlogMediaToCanonicalKey(
      "Morgana – old",
      "https://blog.myl.cl/wp-content/uploads/2025/08/Morgana-old.png",
      new Set([normalizeBanlistKey("Morgana")]),
    ),
    null,
  );
});

test("inferBlogPrintingLabel distingue campañas, rework y fecha de promoción", () => {
  assert.deepEqual(
    inferBlogPrintingLabel(
      "03 Vinculo del Aullido",
      "https://example.test/03-vinculo.webp",
      "2026-05-10T12:00:00",
    ),
    { printingLabel: "Shogun 5 (Onna-Musha)", isRework: false },
  );
  assert.deepEqual(
    inferBlogPrintingLabel(
      "Minotauro shogun 2026",
      "https://example.test/minotauro.webp",
      "2026-02-01T12:00:00",
    ),
    { printingLabel: "Shogun 5 (Onna-Musha)", isRework: false },
  );
  assert.equal(
    inferBlogPrintingLabel(
      "Minotauro shogun",
      "https://example.test/minotauro.webp",
      "2026-04-01T12:00:00",
    ).printingLabel,
    "Shogun",
  );
  assert.equal(
    inferBlogPrintingLabel(
      "Vinculo Nacional PB",
      "https://example.test/vinculo.webp",
      "2025-06-01T12:00:00",
    ).printingLabel,
    "Promo Nacional PB",
  );
  assert.equal(
    inferBlogPrintingLabel(
      "Vinculo_Legendaria",
      "https://example.test/vinculo.webp",
      "2025-06-01T12:00:00",
    ).printingLabel,
    "Versión Legendaria",
  );
  assert.deepEqual(
    inferBlogPrintingLabel(
      "Vinculo rework",
      "https://example.test/vinculo.webp",
      "2025-06-01T12:00:00",
    ),
    { printingLabel: "Rework Oficial", isRework: true },
  );
  assert.deepEqual(
    inferBlogPrintingLabel(
      "Vinculo del Aullido",
      "https://example.test/vinculo.webp",
      "2025-06-01T12:00:00",
    ),
    { printingLabel: "Promo Oficial PB (2025-06)", isRework: false },
  );
});

test("loadBlogAltArts con preferSnapshot no consulta la red", async (t) => {
  const snapshotsDir = await fs.mkdtemp(path.join(os.tmpdir(), "blog-alt-art-offline-"));
  const snapshot = buildSnapshot();
  await saveSnapshot(snapshotsDir, snapshot);
  const originalFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    throw new Error("No debe consultar la red en modo snapshot");
  };
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await fs.rm(snapshotsDir, { recursive: true, force: true });
  });

  const items = await loadBlogAltArts({ canonicalKeys, preferSnapshot: true, snapshotsDir });
  assert.deepEqual(items, snapshot.items);
  assert.equal(requestCount, 0);
});

test("loadBlogAltArts sincroniza incrementalmente, deduplica y conserva el snapshot", async (t) => {
  const snapshotsDir = await fs.mkdtemp(path.join(os.tmpdir(), "blog-alt-art-online-"));
  const previousSnapshot = buildSnapshot();
  await saveSnapshot(snapshotsDir, previousSnapshot);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("after"), previousSnapshot.latestMediaDate);
    assert.equal(url.searchParams.get("media_type"), "image");
    assert.equal(url.searchParams.get("per_page"), "100");
    return new Response(
      JSON.stringify([
        {
          id: 357,
          date: "2026-05-02T10:00:00",
          title: { rendered: "357 Vinculo del Aullido_Legendaria" },
          source_url: "https://blog.myl.cl/wp-content/uploads/vinculo-nuevo.webp",
          media_details: { width: 709, height: 1016 },
        },
        {
          id: 358,
          date: "2026-05-03T10:00:00",
          title: { rendered: "357 Vinculo del Aullido_Legendaria" },
          source_url: "https://blog.myl.cl/wp-content/uploads/vinculo-nuevo.webp",
          media_details: { width: 709, height: 1016 },
        },
        {
          id: 359,
          date: "2026-05-04T10:00:00",
          title: { rendered: "Vinculo del Aullido banner" },
          source_url: "https://blog.myl.cl/wp-content/uploads/banner-vinculo.webp",
          media_details: { width: 709, height: 1016 },
        },
        {
          id: 360,
          date: "2026-05-05T10:00:00",
          title: { rendered: "03 Vinculo del Aullido" },
          source_url: "https://blog.myl.cl/wp-content/uploads/vinculo.jpg",
        },
      ]),
      { status: 200, headers: { "Content-Type": "application/json", "X-WP-TotalPages": "1" } },
    );
  };
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await fs.rm(snapshotsDir, { recursive: true, force: true });
  });

  const items = await loadBlogAltArts({ canonicalKeys, snapshotsDir });
  assert.equal(items.length, 2);
  assert.equal(items[0]?.imageUrl, previousSnapshot.items[0]?.imageUrl);
  assert.equal(items[1]?.mediaId, 358);
  assert.equal(items[1]?.banlistKey, normalizeBanlistKey("Vínculo del Aullido"));
  assert.equal(items[1]?.printingLabel, "Versión Legendaria");

  const saved = JSON.parse(
    await fs.readFile(path.join(snapshotsDir, "blog-alt-arts.json"), "utf8"),
  ) as BlogAltArtSnapshot;
  assert.equal(saved.latestMediaDate, "2026-05-05T10:00:00");
  assert.deepEqual(saved.items, items);
});

test("loadBlogAltArts usa el snapshot previo si falla una página", async (t) => {
  const snapshotsDir = await fs.mkdtemp(path.join(os.tmpdir(), "blog-alt-art-failure-"));
  const previousSnapshot = buildSnapshot();
  await saveSnapshot(snapshotsDir, previousSnapshot);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.searchParams.get("page") === "2") throw new Error("Página no disponible");
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-WP-TotalPages": "2" },
    });
  };
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await fs.rm(snapshotsDir, { recursive: true, force: true });
  });

  const items = await loadBlogAltArts({ canonicalKeys, snapshotsDir });
  assert.deepEqual(items, previousSnapshot.items);
  const saved = JSON.parse(
    await fs.readFile(path.join(snapshotsDir, "blog-alt-arts.json"), "utf8"),
  ) as BlogAltArtSnapshot;
  assert.deepEqual(saved, previousSnapshot);
});
