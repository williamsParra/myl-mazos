import assert from "node:assert/strict";
import test from "node:test";
import {
  getEffectiveMaxCopies,
  getFormatLabel,
  isTarFormat,
  type CardDTO,
} from "../src/types/myl.ts";
import { formatClp, normalizeTextForSearch } from "../src/utils/format.ts";

function makeCard(overrides: Partial<CardDTO> = {}): CardDTO {
  return {
    id: 1,
    edid: "ES-01",
    slug: "test-card",
    name: "Carta de Prueba",
    normalizedName: "carta de prueba",
    editionId: 1,
    editionSlug: "espada-sagrada",
    editionTitle: "Espada Sagrada",
    typeId: 1,
    typeSlug: "aliado",
    typeName: "Aliado",
    raceId: 1,
    raceSlug: "dragon",
    raceName: "Dragón",
    rarityId: 4,
    raritySlug: "real",
    rarityName: "Real",
    cost: 2,
    damage: 2,
    ability: "",
    flavour: "",
    keywordsMask: 0,
    isUnique: false,
    isBasicGold: false,
    isRework: false,
    isOroInicial: false,
    banStatus: "legal",
    banLimit: null,
    subtypes: "",
    printings: ["Espada Sagrada"],
    maxCopies: 3,
    imageUrl: "",
    ...overrides,
  };
}

test("isTarFormat y getFormatLabel distinguen formatos oficiales", () => {
  assert.equal(isTarFormat("racial-edicion"), true);
  assert.equal(isTarFormat("racial-libre"), true);
  assert.equal(isTarFormat("libre"), false);
  assert.match(getFormatLabel("racial-edicion"), /Racial Edición/i);
  assert.match(getFormatLabel("libre"), /Libre/i);
});

test("getEffectiveMaxCopies aplica banlist TAR/DAR, cartas únicas y oro básico", () => {
  const banned = makeCard({ banStatus: "banned", maxCopies: 0 });
  assert.equal(getEffectiveMaxCopies(banned, "racial-edicion"), 0);
  assert.equal(getEffectiveMaxCopies(banned, "libre"), 3);

  const uniqueCard = makeCard({ isUnique: true, maxCopies: 1 });
  assert.equal(getEffectiveMaxCopies(uniqueCard, "racial-edicion"), 1);
  assert.equal(getEffectiveMaxCopies(uniqueCard, "libre"), 1);

  const basicGold = makeCard({ typeSlug: "oro", isBasicGold: true, maxCopies: 50 });
  assert.equal(getEffectiveMaxCopies(basicGold, "racial-edicion"), 50);
  assert.equal(getEffectiveMaxCopies(basicGold, "libre"), 50);

  const limited2 = makeCard({ banStatus: "limited-2", maxCopies: 2 });
  assert.equal(getEffectiveMaxCopies(limited2, "racial-edicion"), 2);
  assert.equal(getEffectiveMaxCopies(limited2, "libre"), 3);
});

test("formatClp y normalizeTextForSearch formatean montos y acentos deterministamente", () => {
  assert.equal(formatClp(0), "$0");
  assert.equal(formatClp(1500), "$1.500");
  assert.equal(formatClp(1250000), "$1.250.000");
  assert.equal(formatClp(-3500), "-$3.500");
  assert.equal(normalizeTextForSearch("Vínculo del Aullido (Rework)"), "vinculo del aullido rework");
});
