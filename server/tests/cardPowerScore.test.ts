import assert from "node:assert/strict";
import test from "node:test";
import {
  computeEditionCalibratedPowerScores,
  explainCardPowerScore,
  type EditionPowerScoreItem,
} from "../src/domain/cardPowerScore.js";
import type { CardSemantics } from "../src/types/domain.js";

function makeSemantics(partial: Partial<CardSemantics> = {}): CardSemantics {
  return {
    roles: [],
    keywords: [],
    triggers: [],
    zones: [],
    targets: [],
    ...partial,
  };
}

function makeItem(
  id: number,
  editionSlug: string,
  overrides: Partial<EditionPowerScoreItem> = {},
): EditionPowerScoreItem {
  return {
    id,
    editionSlug,
    typeSlug: "aliado",
    cost: 2,
    damage: 2,
    ability: "Cuando entra en juego, roba una carta.",
    isUnique: false,
    isBasicGold: false,
    isRework: false,
    isOroInicial: false,
    banStatus: "legal",
    semantics: makeSemantics(),
    ...overrides,
  };
}

test("calibra de forma independiente por edición: la mejor carta de una edición más modesta igual alcanza la cima", () => {
  // Edición A (Espada Sagrada simulada): cartas más lentas y modestas
  const esCards: EditionPowerScoreItem[] = [
    makeItem(1, "espada_sagrada", { cost: 4, damage: 2, ability: "", semantics: makeSemantics() }),
    makeItem(2, "espada_sagrada", { cost: 4, damage: 3, ability: "", semantics: makeSemantics() }),
    makeItem(3, "espada_sagrada", { cost: 3, damage: 2, ability: "Gana 1 a la fuerza.", semantics: makeSemantics({ roles: ["buff"] }) }),
    makeItem(4, "espada_sagrada", { cost: 3, damage: 3, ability: "Gana 1 a la fuerza.", semantics: makeSemantics({ roles: ["buff"] }) }),
    makeItem(5, "espada_sagrada", { cost: 2, damage: 2, ability: "Cuando entra en juego, roba 1 carta.", semantics: makeSemantics({ roles: ["draw"], triggers: ["on_enter"] }) }),
    makeItem(6, "espada_sagrada", { cost: 2, damage: 3, ability: "Imbloqueable. Cuando entra en juego, roba 1 carta.", semantics: makeSemantics({ roles: ["draw", "evasion_unblockable"], keywords: ["imbloqueable"], triggers: ["on_enter"] }) }),
  ];

  // Edición B (Helénica simulada): cartas mucho más explosivas
  const helCards: EditionPowerScoreItem[] = [
    makeItem(11, "helenica", { cost: 2, damage: 3, ability: "Gana 1 a la fuerza.", semantics: makeSemantics({ roles: ["buff"] }) }),
    makeItem(12, "helenica", { cost: 2, damage: 3, ability: "Furia. Gana 1 fuerza.", semantics: makeSemantics({ roles: ["haste_aggro", "buff"], keywords: ["furia"] }) }),
    makeItem(13, "helenica", { cost: 1, damage: 2, ability: "Cuando entra en juego, roba 1 carta.", semantics: makeSemantics({ roles: ["draw"], triggers: ["on_enter"] }) }),
    makeItem(14, "helenica", { cost: 1, damage: 3, ability: "Furia. Cuando entra en juego, busca un Aliado.", semantics: makeSemantics({ roles: ["tutor", "haste_aggro"], keywords: ["furia"], triggers: ["on_enter"] }) }),
    makeItem(15, "helenica", { cost: 1, damage: 3, ability: "Imbloqueable. Furia. Destierra un Aliado oponente.", semantics: makeSemantics({ roles: ["exile", "evasion_unblockable", "haste_aggro"], keywords: ["imbloqueable", "furia"], triggers: ["on_enter"] }) }),
    makeItem(16, "helenica", { cost: 0, damage: 3, ability: "Inafectable. Anula un Talismán y roba 2 cartas.", isRework: true, semantics: makeSemantics({ roles: ["negate_cancel", "draw", "tutor"], keywords: ["inafectable"], triggers: ["on_enter"], utilityTier: 5 }) }),
  ];

  const { scores } = computeEditionCalibratedPowerScores([...esCards, ...helCards]);

  // La mejor carta de Espada Sagrada (#6) y la mejor de Helénica (#16) llegan arriba en sus respectivas ediciones
  assert.ok((scores.get(6) ?? 0) >= 92, `Top Espada Sagrada esperaba >=92, fue ${scores.get(6)}`);
  assert.ok((scores.get(16) ?? 0) >= 92, `Top Helénica esperaba >=92, fue ${scores.get(16)}`);

  // Una carta mediana en Helénica (#11) NO debe superar a la mejor carta de Espada Sagrada (#6)
  assert.ok(
    (scores.get(6) ?? 0) > (scores.get(11) ?? 0),
    `Top ES (${scores.get(6)}) debería superar a la peor de Helénica (${scores.get(11)})`,
  );

  // Cartas vanilla sin habilidad respetan el techo <= 55
  assert.ok((scores.get(1) ?? 0) <= 55);
  assert.ok((scores.get(2) ?? 0) <= 55);
});

test("oros básicos quedan en 48 y cartas en banlist mantienen piso competitivo", () => {
  const items: EditionPowerScoreItem[] = [
    makeItem(100, "espada_sagrada", {
      typeSlug: "oro",
      cost: null,
      damage: null,
      ability: "",
      isBasicGold: true,
    }),
    makeItem(101, "espada_sagrada", {
      typeSlug: "talisman",
      cost: 2,
      damage: null,
      ability: "Anula una carta oponente.",
      banStatus: "banned",
      semantics: makeSemantics({ roles: ["negate_cancel"] }),
    }),
    makeItem(102, "espada_sagrada", {
      typeSlug: "talisman",
      cost: 2,
      damage: null,
      ability: "Destruye un Aliado.",
      banStatus: "limited-1",
      semantics: makeSemantics({ roles: ["destroy"] }),
    }),
  ];

  const { scores } = computeEditionCalibratedPowerScores(items);
  assert.equal(scores.get(100), 48);
  assert.ok((scores.get(101) ?? 0) >= 92);
  assert.ok((scores.get(102) ?? 0) >= 88);

  const breakdown = explainCardPowerScore(101, items);
  assert.ok(breakdown !== null);
  assert.equal(breakdown.finalScore, scores.get(101));
  assert.equal(breakdown.tier, "S");
  assert.ok(breakdown.factors.length >= 3);
  assert.ok(breakdown.factors.some((f) => f.key === "banlist"));
});

test("calibra Aliados por Edición + Raza y aplica pesos específicos a Talismanes/Armas/Tótems", () => {
  // 6 Faeries más modestos vs 6 Caballeros muy explosivos en la misma edición
  const faeries: EditionPowerScoreItem[] = Array.from({ length: 6 }, (_, i) =>
    makeItem(200 + i, "espada_sagrada", {
      raceSlug: "faerie",
      cost: i >= 4 ? 2 : 3,
      damage: i >= 4 ? 2 : 1,
      ability: i >= 3 ? "Cuando entra en juego, roba una carta." : "Gana 1 a la fuerza.",
      semantics: makeSemantics({
        roles: i >= 4 ? ["draw", "evasion_unblockable"] : ["buff"],
        triggers: i >= 3 ? ["on_enter"] : [],
      }),
    }),
  );
  const knights: EditionPowerScoreItem[] = Array.from({ length: 6 }, (_, i) =>
    makeItem(300 + i, "espada_sagrada", {
      raceSlug: "caballero",
      cost: 1,
      damage: 3,
      ability: "Furia. Imbloqueable. Cuando entra en juego, busca un Aliado y destierra.",
      semantics: makeSemantics({
        roles: ["tutor", "exile", "haste_aggro", "evasion_unblockable"],
        keywords: ["furia", "imbloqueable"],
        triggers: ["on_enter"],
        utilityTier: 5,
      }),
    }),
  );

  const all = [...faeries, ...knights];
  const { scores } = computeEditionCalibratedPowerScores(all);
  const topFaerieBreakdown = explainCardPowerScore(205, all);

  assert.ok(topFaerieBreakdown !== null);
  assert.equal(topFaerieBreakdown.ranking?.bucketScope, "edition_race");
  assert.equal(topFaerieBreakdown.ranking?.totalInBucket, 6);
  // El mejor Faerie de su raza llega a Tier S dentro de Faeries aunque Caballeros sean más explosivos
  assert.ok((scores.get(205) ?? 0) >= 88, `Top Faerie esperaba >=88, fue ${scores.get(205)}`);
  assert.equal(topFaerieBreakdown.tier, "S");

  // Talismán reactivo barato recibe factor talisman_reactive
  const talisman = makeItem(400, "espada_sagrada", {
    typeSlug: "talisman",
    cost: 1,
    damage: null,
    ability: "En Guerra de Talismanes, anula un Talismán oponente.",
    semantics: makeSemantics({ roles: ["negate_cancel"], triggers: ["response_war"] }),
  });
  const talismanBreakdown = explainCardPowerScore(400, [talisman]);
  assert.ok(talismanBreakdown?.factors.some((f) => f.key === "talisman_reactive"));
});
