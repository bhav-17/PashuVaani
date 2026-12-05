import assert from "node:assert/strict";
import test from "node:test";
import {
  checkTursoConnectivity,
  createTursoClient,
} from "../src/lib/db/turso-client.ts";

test("creates isolated Turso client instances for injected fetchers", () => {
  const config = {
    url: "https://farm-db-example.turso.io",
    authToken: "secret",
    requestTimeoutMs: 1000,
  };
  const fetcher = async () => new Response(JSON.stringify({
    baton: null,
    results: [
      { type: "ok", response: { type: "execute", result: { cols: [], rows: [] } } },
      { type: "ok", response: { type: "close" } },
    ],
  }), { status: 200 });
  const first = createTursoClient(config, fetcher);
  const second = createTursoClient(config, fetcher);
  assert.notEqual(first, second);
});

test("connectivity check verifies SELECT 1 and returns latency", async () => {
  const client = createTursoClient({
    url: "https://farm-db-example.turso.io",
    authToken: "secret",
    requestTimeoutMs: 1000,
  }, async () => new Response(JSON.stringify({
    baton: null,
    results: [
      {
        type: "ok",
        response: {
          type: "execute",
          result: {
            cols: [{ name: "ready" }],
            rows: [[{ type: "integer", value: "1" }]],
          },
        },
      },
      { type: "ok", response: { type: "close" } },
    ],
  }), { status: 200 }));

  const result = await checkTursoConnectivity(client);
  assert.equal(result.ok, true);
  assert.ok(result.latencyMs >= 0);
});

test("connectivity check rejects unexpected query results", async () => {
  const client = createTursoClient({
    url: "https://farm-db-example.turso.io",
    authToken: "secret",
    requestTimeoutMs: 1000,
  }, async () => new Response(JSON.stringify({
    baton: null,
    results: [
      {
        type: "ok",
        response: {
          type: "execute",
          result: {
            cols: [{ name: "ready" }],
            rows: [[{ type: "integer", value: "0" }]],
          },
        },
      },
      { type: "ok", response: { type: "close" } },
    ],
  }), { status: 200 }));

  await assert.rejects(() => checkTursoConnectivity(client), /unexpected result/);
});
