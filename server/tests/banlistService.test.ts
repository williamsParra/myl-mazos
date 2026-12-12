import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeHtmlText,
  normalizeBanlistKey,
  parseOfficialEspadaSagradaBanlistHtml,
  parseOfficialPrimerBloqueBanlistHtml,
} from "../src/services/banlistService.js";
import {
  detectPrimerBloqueSubtypes,
  parseReikoCardsJsStatic,
} from "../src/services/syncService.js";

test("parseOfficialEspadaSagradaBanlistHtml extrae Prohibidas, Limitadas a 1 y a 2 por encabezado semántico", () => {
  const sampleHtml = `
    <h3>Cartas Prohibidas</h3>
    <table>
      <tr><th>Espada Sagrada</th><th>Helénica</th></tr>
      <tr><td>Juglares</td><td>Hogar de Demonios</td></tr>
      <tr><td>Drag&#243;n Dorado</td><td>Rayos</td></tr>
    </table>
    <h3>Cartas Limitadas a 1 copia</h3>
    <table>
      <tr><th>Helénica</th><th>Espada Sagrada</th></tr>
      <tr><td>La Iliada</td><td>Dama del Lago</td></tr>
      <tr><td></td><td>Taliesin</td></tr>
    </table>
    <h3>Cartas Limitadas a 2 copias</h3>
    <table>
      <tr><th>Espada Sagrada</th><th>Helénica</th></tr>
      <tr><td>Ma&#8217;arrat an &#8211; Num&aacute;n</td><td>Afrodita</td></tr>
      <tr><td>Herrero</td><td>Helios</td></tr>
    </table>
  `;

  const rules = parseOfficialEspadaSagradaBanlistHtml(sampleHtml);
  const byKey = new Map(rules.map((r) => [r.normalizedName, r]));

  assert.equal(byKey.get(normalizeBanlistKey("Juglares"))?.banStatus, "banned");
  assert.equal(byKey.get(normalizeBanlistKey("Juglares"))?.maxCopies, 0);
  assert.equal(byKey.get(normalizeBanlistKey("Dragón Dorado"))?.banStatus, "banned");
  // Alias Dama del Lago -> La Dama del Lago + detección dinámica de columna 1
  assert.equal(byKey.get(normalizeBanlistKey("La Dama del Lago"))?.banStatus, "limited-1");
  assert.equal(byKey.get(normalizeBanlistKey("Taliesin"))?.banStatus, "limited-1");
  assert.equal(byKey.get(normalizeBanlistKey("Ma'arrat an-Numán"))?.banStatus, "limited-2");
  assert.equal(byKey.get(normalizeBanlistKey("Draco Águila"))?.banStatus, "special-6");
  assert.equal(byKey.get(normalizeBanlistKey("Draco Águila"))?.maxCopies, 6);
  // No debe importar cartas de Helénica
  assert.equal(byKey.has(normalizeBanlistKey("Hogar de Demonios")), false);
  assert.equal(byKey.has(normalizeBanlistKey("La Iliada")), false);
  assert.equal(byKey.has(normalizeBanlistKey("Afrodita")), false);
});

test("decodeHtmlText preserva mayúsculas y quita tags antes de decodificar entidades", () => {
  assert.equal(decodeHtmlText("<span>&Aacute;guila &amp; &lt;III&gt;</span>"), "Águila & <III>");
  assert.equal(decodeHtmlText("Ma&#039;arrat"), "Ma'arrat");
});

test("parseReikoCardsJsStatic parsea cards.js estáticamente sin ejecutar JS", () => {
  const sample = `// comentario
const CARDS = [
  { id: "MYL-0101", name: "Draco Conjurador", cost: 3, isRework: true, race: "Dragón", description: "Busca un Oro: cualquiera." },
  { id: 'MYL-0196', name: 'Juglares', cost: 0, race: null, banListRE: 0, },
];`;
  const parsed = parseReikoCardsJsStatic(sample) as Array<Record<string, unknown>>;
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]!.name, "Draco Conjurador");
  assert.equal(parsed[0]!.isRework, true);
  assert.equal(parsed[1]!.name, "Juglares");
  assert.equal(parsed[1]!.race, null);
});

test("parseOfficialPrimerBloqueBanlistHtml parsea las 4 ediciones PB y separa celdas multilínea con <br>", () => {
  const sampleHtml = `
    <h3>Cartas Prohibidas</h3>
    <table>
      <tr><th>Espada Sagrada</th><th>Helénica</th><th>Hijos de Daana</th><th>Dominios de Ra</th></tr>
      <tr><td>Juglares</td><td>Marco Antonio</td><td>Kobold</td><td>Beni Hassam</td></tr>
    </table>
    <h3>Cartas Limitadas a 1 copia</h3>
    <table>
      <tr><th>Espada Sagrada</th><th>Helénica</th><th>Hijos de Daana</th><th>Dominios de Ra</th></tr>
      <tr><td>Dama del Lago</td><td>La Iliada</td><td>Berserker</td><td>Mineros de Lapislazuli<br>Flechas de Lava</td></tr>
    </table>
    <h3>Cartas Limitadas a 2 copias</h3>
    <table>
      <tr><th>Espada Sagrada</th><th>Helénica</th><th>Hijos de Daana</th><th>Dominios de Ra</th></tr>
      <tr><td>Melchor</td><td>Afrodita</td><td>Conand</td><td>Montuhopet II</td></tr>
    </table>
  `;

  const rules = parseOfficialPrimerBloqueBanlistHtml(sampleHtml);
  const byKey = new Map(rules.map((r) => [r.normalizedName, r]));

  assert.equal(byKey.get(normalizeBanlistKey("Juglares"))?.editionScope, "espada-sagrada");
  assert.equal(byKey.get(normalizeBanlistKey("Marco Antonio"))?.editionScope, "helenica");
  assert.equal(byKey.get(normalizeBanlistKey("Kobold"))?.editionScope, "hijos-de-daana");
  assert.equal(byKey.get(normalizeBanlistKey("Beni Hassam"))?.editionScope, "dominios-de-ra");
  // Alias Berserker -> Berserk y split <br> en Dominios de Ra
  assert.equal(byKey.get(normalizeBanlistKey("Berserk"))?.banStatus, "limited-1");
  assert.equal(byKey.get(normalizeBanlistKey("Mineros de Lapislázuli"))?.banStatus, "limited-1");
  assert.equal(byKey.get(normalizeBanlistKey("Flechas de Lava"))?.banStatus, "limited-1");
  assert.equal(byKey.get(normalizeBanlistKey("Melchor"))?.banStatus, "limited-2");
  assert.equal(byKey.get(normalizeBanlistKey("Montuhopet II"))?.banStatus, "limited-2");
});

test("detectPrimerBloqueSubtypes identifica los 6 arquetipos oficiales PB 2026", () => {
  assert.equal(detectPrimerBloqueSubtypes("Draco de Inverness", ""), "Draco");
  assert.equal(detectPrimerBloqueSubtypes("Sir Tor", "Junto a 2 o más Aliados Sir"), "Sir");
  assert.equal(detectPrimerBloqueSubtypes("Goblin Berserker", "Destierra cartas Goblin"), "Goblin");
  assert.equal(detectPrimerBloqueSubtypes("Telestris, la Amazona", ""), "Amazona");
  assert.equal(detectPrimerBloqueSubtypes("Musa Urania", "Todos los Aliados Musa"), "Musa");
  assert.equal(detectPrimerBloqueSubtypes("Minotauro del Hades", ""), "Minotauro");
});
