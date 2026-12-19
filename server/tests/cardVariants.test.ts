import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalVariantKey,
  detectVariantIsRework,
  upsertCanonicalVariant,
  type CanonicalVariantOwner,
} from "../src/services/syncService.js";

function createOwner(): CanonicalVariantOwner {
  return { banlistKey: "espada sagrada", variants: [] };
}

const classic = {
  cost: 3,
  damage: 2,
  ability: "Cuando entra en juego, roba una carta.",
};

test("upsertCanonicalVariant deduplica por imageUrl y conserva la variante existente", () => {
  const owner = createOwner();
  const imageUrl = "https://example.test/espada-sagrada/clasica.webp";
  const first = upsertCanonicalVariant(owner, {
    ...classic,
    imageUrl,
    source: "reiko-pbx",
    printingLabel: "Espada Sagrada (Clásica)",
    isRework: false,
  });
  const duplicate = upsertCanonicalVariant(owner, {
    ...classic,
    imageUrl: ` ${imageUrl} `,
    source: "myl-lpb4",
    printingLabel: "Leyendas PB 4.0",
  });

  assert.equal(owner.variants.length, 1);
  assert.equal(duplicate, first);
  assert.equal(duplicate.variantKey, first.variantKey);
  assert.equal(duplicate.imageUrl, imageUrl);
});

test("buildCanonicalVariantKey es estable y distingue cartas e imágenes", () => {
  const imageUrl = "https://example.test/cartas/sir-owen.png";
  const key = buildCanonicalVariantKey("Sir Owen", imageUrl);

  assert.equal(key, buildCanonicalVariantKey("  sir owen  ", ` ${imageUrl} `));
  assert.notEqual(
    key,
    buildCanonicalVariantKey("Sir Owen", "https://example.test/cartas/sir-owen-rework.png"),
  );
  assert.notEqual(key, buildCanonicalVariantKey("Sir Tor", imageUrl));
});

test("detectVariantIsRework reconoce cambios de coste, fuerza y habilidad sin perder la clásica", () => {
  assert.equal(detectVariantIsRework(classic, { ...classic }), false);
  assert.equal(detectVariantIsRework(classic, { ...classic, cost: 4 }), true);
  assert.equal(detectVariantIsRework(classic, { ...classic, damage: 3 }), true);
  assert.equal(
    detectVariantIsRework(classic, { ...classic, ability: "Puede atacar cuando entra en juego." }),
    true,
  );

  const owner = createOwner();
  upsertCanonicalVariant(owner, {
    ...classic,
    imageUrl: "https://example.test/cartas/clasica.png",
    source: "reiko-pbx",
    printingLabel: "Espada Sagrada (Clásica)",
    isRework: false,
  });
  upsertCanonicalVariant(owner, {
    ...classic,
    cost: 4,
    imageUrl: "https://example.test/cartas/rework.png",
    source: "lpb4-kits-2026",
    printingLabel: "Rework 25 Años Kit Draco LPB 4.0",
  });

  assert.equal(owner.variants.length, 2);
  assert.equal(owner.variants[0]?.isRework, false);
  assert.equal(owner.variants[1]?.isRework, true);
});
