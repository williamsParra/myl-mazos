import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import test from "node:test";
import { createApp } from "../src/app.js";

interface MockResponse {
  status: number;
  body: unknown;
}

/**
 * Invoca la app Express en memoria sin abrir sockets TCP (100% determinista y sandbox-safe).
 */
async function invokeApp(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  jsonBody?: unknown,
): Promise<MockResponse> {
  const payload = jsonBody !== undefined ? Buffer.from(JSON.stringify(jsonBody), "utf8") : Buffer.alloc(0);
  const req = Readable.from(payload.length > 0 ? [payload] : []) as unknown as IncomingMessage;
  req.method = method;
  req.url = url;
  req.headers = {
    host: "localhost",
    ...(jsonBody !== undefined
      ? { "content-type": "application/json", "content-length": String(payload.length) }
      : {}),
  };

  return new Promise<MockResponse>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const headers = new Map<string, string | string[]>();
    const res = new EventEmitter() as unknown as ServerResponse & {
      statusCode: number;
      headersSent: boolean;
    };
    res.statusCode = 200;
    res.headersSent = false;
    res.setHeader = ((name: string, value: number | string | readonly string[]) => {
      headers.set(name.toLowerCase(), Array.isArray(value) ? [...value] : String(value));
      return res;
    }) as ServerResponse["setHeader"];
    res.getHeader = ((name: string) => headers.get(name.toLowerCase())) as ServerResponse["getHeader"];
    res.removeHeader = ((name: string) => {
      headers.delete(name.toLowerCase());
    }) as ServerResponse["removeHeader"];
    res.writeHead = ((code: number) => {
      res.statusCode = code;
      res.headersSent = true;
      return res;
    }) as ServerResponse["writeHead"];
    res.write = ((chunk: string | Buffer) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    }) as ServerResponse["write"];
    res.end = ((chunk?: string | Buffer) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      res.headersSent = true;
      const raw = Buffer.concat(chunks).toString("utf8");
      let parsed: unknown = raw;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        // conservar texto plano si no es JSON
      }
      resolve({ status: res.statusCode, body: parsed });
      return res;
    }) as ServerResponse["end"];

    try {
      app(req, res, (err: unknown) => {
        if (err) reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

test("Rutas HTTP: validación Zod en /api/inventory, /api/cards/:id/variants y /api/decks/graph", async () => {
  const app = createApp();

  // 1. PUT /api/inventory/:cardId rechaza forSaleQty > ownedQty
  const resOverSale = await invokeApp(app, "PUT", "/api/inventory/100", {
    ownedQty: 1,
    forSaleQty: 3,
    unitPriceClp: 1500,
    condition: "NM",
    note: "",
    variantId: null,
  });
  assert.equal(resOverSale.status, 400);

  // 2. PUT /api/inventory/:cardId rechaza condición inválida
  const resBadCond = await invokeApp(app, "PUT", "/api/inventory/100", {
    ownedQty: 2,
    forSaleQty: 1,
    unitPriceClp: 1500,
    condition: "MINT_FAKE",
    note: "",
    variantId: null,
  });
  assert.equal(resBadCond.status, 400);

  // 3. GET /api/cards/abc/variants rechaza ID no numérico
  const resBadCardId = await invokeApp(app, "GET", "/api/cards/abc/variants");
  assert.equal(resBadCardId.status, 400);

  // 4. POST /api/decks/optimize rechaza maxSwaps fuera de rango
  const resBadOpt = await invokeApp(app, "POST", "/api/decks/optimize", {
    format: "racial-edicion",
    cards: [],
    maxSwaps: 99,
  });
  assert.equal(resBadOpt.status, 400);

  // 5. POST /api/decks/graph rechaza formato inválido
  const resBadGraph = await invokeApp(app, "POST", "/api/decks/graph", {
    format: "formato-inexistente",
    cards: [],
  });
  assert.equal(resBadGraph.status, 400);

  // 6. GET /api/decks/:id/snapshots rechaza UUID inválido
  const resBadSnapList = await invokeApp(app, "GET", "/api/decks/no-es-uuid/snapshots");
  assert.equal(resBadSnapList.status, 400);

  // 7. POST /api/decks/:id/snapshots rechaza label vacío
  const resBadSnapCreate = await invokeApp(
    app,
    "POST",
    "/api/decks/00000000-0000-4000-8000-000000000001/snapshots",
    { label: "   " },
  );
  assert.equal(resBadSnapCreate.status, 400);

  // 8. GET /api/cards rechaza role o keyword fuera de catálogo
  const resBadRole = await invokeApp(app, "GET", "/api/cards?role=rol_inexistente");
  assert.equal(resBadRole.status, 400);
  const resBadKeyword = await invokeApp(app, "GET", "/api/cards?keyword=kw_inexistente");
  assert.equal(resBadKeyword.status, 400);

  // 9. Ruta desconocida devuelve 404 JSON
  const res404 = await invokeApp(app, "GET", "/api/ruta-que-no-existe");
  assert.equal(res404.status, 404);
});
