import assert from "node:assert/strict";
import test from "node:test";
import {
  extractAbilitySnippet,
  matchesCardLocally,
  normalizeSearchText,
  tokenizeSearchQuery,
} from "../src/utils/cardSearch.ts";

test("normalizeSearchText quita acentos y normaliza espacios", () => {
  assert.equal(normalizeSearchText("  Destiérra   un Aliádo "), "destierra un aliado");
});

test("tokenizeSearchQuery separa tokens, conserva números y elimina duplicados", () => {
  assert.deepEqual(tokenizeSearchQuery("roba 2 cartas y roba"), ["roba", "2", "cartas"]);
  assert.deepEqual(tokenizeSearchQuery("+1 fuerza"), ["+1", "fuerza"]);
  assert.deepEqual(tokenizeSearchQuery("   "), []);
});

test("matchesCardLocally busca por habilidad, múltiples palabras y conjugaciones", () => {
  const card = {
    name: "Dragón Dorado",
    ability: "Cuando entra en juego, puedes robar 2 cartas y desterrar un Aliado oponente.",
    subtypes: "Draco",
    editionTitle: "Espada Sagrada",
    typeName: "Aliado",
  };

  assert.equal(matchesCardLocally(card, "roba"), true);
  assert.equal(matchesCardLocally(card, "roba 2"), true);
  assert.equal(matchesCardLocally(card, "destierra aliado"), true);
  assert.equal(matchesCardLocally(card, "detierra"), true, "Debe tolerar typo 'detierra'");
  assert.equal(matchesCardLocally(card, "detierra aliado"), true);
  assert.equal(matchesCardLocally(card, "anula"), false);

  // Ámbito solo nombre vs solo habilidad
  assert.equal(matchesCardLocally(card, "roba", "", "name"), false);
  assert.equal(matchesCardLocally(card, "dragon", "", "name"), true);
  assert.equal(matchesCardLocally(card, "dragon", "", "ability"), false);
  assert.equal(matchesCardLocally(card, "roba", "", "ability"), true);
});

test("extractAbilitySnippet resalta coincidencias preservando acentos y recorta con elipsis", () => {
  const ability =
    "En tu Fase de Vigilia, una vez por turno, puedes pagar 2 Oros para desterrar un Aliado oponente y luego robar una carta de tu Mazo Castillo.";

  const snippet = extractAbilitySnippet(ability, "detierra", 80);
  assert.ok(snippet);
  assert.ok(snippet.segments.some((s) => s.highlight && s.text.toLowerCase().includes("desterrar")));
  assert.ok(snippet.text.includes("…"));

  const noMatch = extractAbilitySnippet(ability, "imbloqueable");
  assert.equal(noMatch, null);

  const accentAbility = "Destruye un Talismán oponente y roba una carta.";
  const accentSnippet = extractAbilitySnippet(accentAbility, "talisman", 120);
  assert.ok(accentSnippet);
  assert.ok(accentSnippet.segments.some((s) => s.highlight && s.text === "Talismán"));
});
