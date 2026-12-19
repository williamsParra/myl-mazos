import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
  computeArtDHash,
  decideVisualDuplicatesForCard,
  hammingDistanceHex64,
  type VariantForDedupe,
} from "../src/services/artDedupeService.js";

async function makeGradientPng(invert = false): Promise<Buffer> {
  const width = 100;
  const height = 140;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const val = invert ? 255 - Math.round((x / width) * 255) : Math.round((x / width) * 255);
      const i = (y * width + x) * 3;
      raw[i] = val;
      raw[i + 1] = val;
      raw[i + 2] = val;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

test("computeArtDHash y hammingDistanceHex64 distinguen imágenes iguales de distintas", async () => {
  const imgA = await makeGradientPng(false);
  const imgAWebp = await sharp(imgA).webp({ quality: 80 }).toBuffer();
  const imgB = await makeGradientPng(true);

  const hashA = await computeArtDHash(imgA);
  const hashAWebp = await computeArtDHash(imgAWebp);
  const hashB = await computeArtDHash(imgB);

  assert.equal(hashA.length, 33); // 16 hex (art) + ':' + 16 hex (full)
  assert.ok(hammingDistanceHex64(hashA, hashAWebp) <= 2, "PNG y WebP del mismo arte deben coincidir");
  assert.ok(hammingDistanceHex64(hashA, hashB) >= 32, "Artes distintos deben tener Hamming alto");
});

test("decideVisualDuplicatesForCard fusiona duplicados visuales pero preserva Clásica vs Rework", () => {
  const base: Omit<VariantForDedupe, "id" | "source" | "printingLabel" | "imageUrl" | "isDefault" | "isRework" | "cost" | "ability" | "artDHash"> = {
    cardId: 100,
    damage: null,
  };

  const variants: VariantForDedupe[] = [
    {
      ...base,
      id: 1,
      source: "reiko-pbx",
      printingLabel: "Espada Sagrada (Clásica)",
      imageUrl: "https://example.com/1.jpg",
      isDefault: true,
      isRework: false,
      cost: 3,
      ability: "Roba 1 carta.",
      artDHash: "0123456789abcdef",
    },
    {
      ...base,
      id: 2,
      source: "elmeta-aniversario",
      printingLabel: "Aniversario",
      imageUrl: "https://example.com/2.webp",
      isDefault: false,
      isRework: false,
      cost: 3,
      ability: "Roba 1 carta.",
      artDHash: "0123456789abcdee", // Hamming = 1 (duplicado visual)
    },
    {
      ...base,
      id: 3,
      source: "blog-myl",
      printingLabel: "Shogun 5 (Onna-Musha)",
      imageUrl: "https://example.com/3.png",
      isDefault: false,
      isRework: false,
      cost: 3,
      ability: "Roba 1 carta.",
      artDHash: "fedcba9876543210", // Arte distinto
    },
    {
      ...base,
      id: 4,
      source: "lpb4-kits-2026",
      printingLabel: "Rework LPB 4.0",
      imageUrl: "https://example.com/4.png",
      isDefault: false,
      isRework: true,
      cost: 2,
      ability: "Roba 2 cartas.",
      artDHash: "0123456789abcdef", // Mismo arte que 1, pero Rework con texto/coste distinto
    },
  ];

  const decisions = decideVisualDuplicatesForCard(variants, 6);
  const keptIds = decisions.map((d) => d.keepId).sort((a, b) => a - b);
  const dupIds = decisions.flatMap((d) => d.duplicateIds);

  assert.deepEqual(keptIds, [1, 3, 4], "Debe conservar Clásica (1), Arte Shogun (3) y Rework (4)");
  assert.deepEqual(dupIds, [2], "Debe marcar solo la copia visualmente duplicada (2)");
});
