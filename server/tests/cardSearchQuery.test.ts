import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCardSearchOrderSql,
  buildCardSearchSql,
  escapeLikePattern,
  expandSpanishMylToken,
  parseSearchTokens,
} from "../src/domain/cardSearchQuery.js";

test("parseSearchTokens normaliza acentos, elimina stopwords de relleno y duplicados", () => {
  assert.deepEqual(parseSearchTokens("  Destiérra   Aliado  "), ["destierra", "aliado"]);
  assert.deepEqual(parseSearchTokens("roba una carta"), ["roba", "carta"]);
  assert.deepEqual(parseSearchTokens("roba 2 cartas y roba"), ["roba", "2", "cartas"]);
  assert.deepEqual(parseSearchTokens("   "), []);
  assert.deepEqual(parseSearchTokens("+1 fuerza"), ["+1", "fuerza"]);
});

test("escapeLikePattern escapa %, _ y barra invertida", () => {
  assert.equal(escapeLikePattern("100%_test\\x"), "100\\%\\_test\\\\x");
});

test("expandSpanishMylToken expande conjugaciones clave de MyL y typo 'detierra'", () => {
  const roba = expandSpanishMylToken("roba");
  assert.ok(roba.variants.includes("robar"));
  assert.ok(roba.roles.includes("draw"));

  const robar = expandSpanishMylToken("robar");
  assert.ok(robar.variants.includes("roba"));
  assert.ok(robar.roles.includes("draw"));

  const detierra = expandSpanishMylToken("detierra");
  assert.ok(detierra.variants.includes("destierra"));
  assert.ok(detierra.variants.includes("desterrar"));
  assert.ok(detierra.roles.includes("exile"));

  const destruye = expandSpanishMylToken("destruye");
  assert.ok(destruye.variants.includes("destrui"));
  assert.ok(destruye.roles.includes("destroy"));

  const anula = expandSpanishMylToken("anula");
  assert.ok(anula.variants.includes("anul"));
  assert.ok(anula.roles.includes("negate_cancel"));
});

test("buildCardSearchSql referencia exactamente todos los parámetros empujados (compatible con countSql)", () => {
  const params: unknown[] = [];
  const pushParam = (val: unknown) => {
    params.push(val);
    return `$${params.length}`;
  };

  const whereSql = buildCardSearchSql({
    q: "detierra aliado",
    searchIn: "all",
    pushParam,
  });

  assert.ok(whereSql);
  assert.ok(whereSql.includes(" AND "), "Debe unir tokens con AND");
  assert.ok(whereSql.includes("c.search_text ILIKE"), "En modo all busca en c.search_text");
  assert.ok(whereSql.includes("to_tsvector('spanish', c.search_text)"), "Debe incluir stemming español");
  assert.ok(whereSql.includes("word_similarity("), "Debe incluir word_similarity para tokens >= 5 chars");
  assert.ok(whereSql.includes("c.semantics->'roles' ?"), "Debe incluir roles semánticos en modo all");

  // Invariante crítica para PostgreSQL: todos los $1..$N deben aparecer en whereSql
  for (let i = 1; i <= params.length; i += 1) {
    assert.ok(
      whereSql.includes(`$${i}`),
      `El parámetro $${i} fue agregado a params pero no se usa en whereSql`,
    );
  }

  const orderSql = buildCardSearchOrderSql({
    q: "detierra aliado",
    searchIn: "all",
    pushParam,
  });
  assert.ok(orderSql.includes("CASE"));
  assert.ok(orderSql.endsWith(","));
});

test("buildCardSearchSql en modo 'name' restringe a c.normalized_name y omite roles semánticos", () => {
  const params: unknown[] = [];
  const pushParam = (val: unknown) => {
    params.push(val);
    return `$${params.length}`;
  };

  const whereSql = buildCardSearchSql({
    q: "roba",
    searchIn: "name",
    pushParam,
  });

  assert.ok(whereSql);
  assert.ok(whereSql.includes("c.normalized_name ILIKE"));
  assert.ok(!whereSql.includes("c.semantics->'roles'"));
  assert.ok(!whereSql.includes("word_similarity("), "Tokens < 5 chars no deben usar word_similarity");
});

test("buildCardSearchSql en modo 'ability' restringe a ability sin acentos", () => {
  const params: unknown[] = [];
  const pushParam = (val: unknown) => {
    params.push(val);
    return `$${params.length}`;
  };

  const whereSql = buildCardSearchSql({
    q: "roba 2",
    searchIn: "ability",
    pushParam,
  });

  assert.ok(whereSql);
  assert.ok(whereSql.includes("LOWER(unaccent(COALESCE(c.ability, '')))"));
  assert.ok(!whereSql.includes("c.normalized_name"));
  assert.ok(whereSql.includes(" AND "));
});

test("buildCardSearchSql retorna null si la consulta está vacía", () => {
  const whereSql = buildCardSearchSql({
    q: "   ",
    pushParam: () => "$1",
  });
  assert.equal(whereSql, null);
});
