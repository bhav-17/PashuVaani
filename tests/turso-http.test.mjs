import assert from "node:assert/strict";
import test from "node:test";
import {
  getTursoConfig,
  TursoHttpClient,
  TursoHttpError,
} from "../src/lib/db/turso-http.ts";

const config = {
  url: "https://farm-db-example.turso.io",
  authToken: "test-token",
  requestTimeoutMs: 1000,
};

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("requires URL and auth token together", () => {
  assert.equal(getTursoConfig({}), null);
  assert.throws(() => getTursoConfig({ TURSO_DATABASE_URL: "libsql://farm-db.turso.io" }), /both/);
  assert.throws(() => getTursoConfig({ TURSO_AUTH_TOKEN: "token" }), /both/);
});

test("normalizes libsql URLs and rejects insecure remote endpoints", () => {
  const parsed = getTursoConfig({
    TURSO_DATABASE_URL: "libsql://farm-db.turso.io",
    TURSO_AUTH_TOKEN: "secret",
  });
  assert.equal(parsed?.url, "https://farm-db.turso.io");
  assert.throws(() => getTursoConfig({
    TURSO_DATABASE_URL: "http://farm-db.turso.io",
    TURSO_AUTH_TOKEN: "secret",
  }), /HTTPS/);
});

test("serializes positional SQL values and maps rows and metadata", async () => {
  let requestBody;
  const client = new TursoHttpClient(config, async (url, init) => {
    assert.equal(url, "https://farm-db-example.turso.io/v2/pipeline");
    assert.equal(init.headers.Authorization, "Bearer test-token");
    requestBody = JSON.parse(init.body);
    return response({
      baton: null,
      results: [
        {
          type: "ok",
          response: {
            type: "execute",
            result: {
              cols: [{ name: "id" }, { name: "name" }, { name: "active" }],
              rows: [[
                { type: "integer", value: "42" },
                { type: "text", value: "Gauri" },
                { type: "integer", value: "1" },
              ]],
              affected_row_count: 1,
              last_insert_rowid: "42",
            },
          },
        },
        { type: "ok", response: { type: "close" } },
      ],
    });
  });

  const result = await client.execute("SELECT ?, ?, ?", [42, "Gauri", true]);
  assert.deepEqual(result.rows, [{ id: 42, name: "Gauri", active: 1 }]);
  assert.equal(result.rowsAffected, 1);
  assert.equal(result.lastInsertRowid, 42n);
  assert.deepEqual(requestBody.requests[0].stmt.args, [
    { type: "integer", value: "42" },
    { type: "text", value: "Gauri" },
    { type: "integer", value: "1" },
  ]);
  assert.equal(requestBody.requests[1].type, "close");
});

test("preserves blobs, nulls, floats, and large integer values", async () => {
  let requestBody;
  const client = new TursoHttpClient(config, async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return response({
      baton: null,
      results: [{
        type: "ok",
        response: {
          type: "execute",
          result: {
            cols: [{ name: "blob" }, { name: "nullable" }, { name: "ratio" }, { name: "large" }],
            rows: [[
              { type: "blob", base64: "AQID" },
              { type: "null" },
              { type: "float", value: 1.25 },
              { type: "integer", value: "9007199254740993" },
            ]],
          },
        },
      }, { type: "ok", response: { type: "close" } }],
    });
  });
  const result = await client.execute("SELECT ?, ?, ?, ?", [
    new Uint8Array([1, 2, 3]), null, 1.25, 9007199254740993n,
  ]);
  assert.deepEqual([...result.rows[0].blob], [1, 2, 3]);
  assert.equal(result.rows[0].nullable, null);
  assert.equal(result.rows[0].ratio, 1.25);
  assert.equal(result.rows[0].large, 9007199254740993n);
  assert.deepEqual(requestBody.requests[0].stmt.args[0], { type: "blob", base64: "AQID" });
});

test("uses a single baton stream for transactions and rolls back failed work", async () => {
  const requests = [];
  let call = 0;
  const client = new TursoHttpClient(config, async (_url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    call += 1;
    if (call === 2) {
      return response({ baton: "baton-2", results: [{ type: "ok", response: { type: "execute", result: {} } }] });
    }
    return response({
      baton: call === 1 ? "baton-1" : null,
      results: body.requests.map((request) => ({
        type: "ok",
        response: request.type === "execute" ? { type: "execute", result: {} } : { type: "close" },
      })),
    });
  });
  await client.transaction(async (tx) => {
    await tx.execute("INSERT INTO farm_events (name) VALUES (?)", ["recorded"]);
  });
  assert.equal(requests[0].requests[0].stmt.sql, "BEGIN IMMEDIATE");
  assert.equal(requests[1].baton, "baton-1");
  assert.equal(requests[1].requests[0].stmt.sql, "INSERT INTO farm_events (name) VALUES (?)");
  assert.equal(requests[2].requests[0].stmt.sql, "COMMIT");
  assert.equal(requests[2].requests[1].type, "close");
});

test("surfaces HTTP and Hrana statement errors", async () => {
  const httpClient = new TursoHttpClient(config, async () => response({}, 503));
  await assert.rejects(() => httpClient.execute("SELECT 1"), TursoHttpError);

  const sqlClient = new TursoHttpClient(config, async () => response({
    baton: null,
    results: [{ type: "error", error: { message: "no such table: missing", code: "SQLITE_ERROR" } }],
  }));
  await assert.rejects(() => sqlClient.execute("SELECT * FROM missing"), /no such table/);
});

test("rolls back using the latest baton when a statement fails", async () => {
  const calls = [];
  let index = 0;
  const client = new TursoHttpClient(config, async (_url, init) => {
    const request = JSON.parse(init.body);
    calls.push(request);
    index += 1;
    if (index === 1) {
      return response({ baton: "baton-after-begin", results: [{ type: "ok", response: { type: "execute", result: {} } }] });
    }
    if (index === 2) {
      return response({ baton: "baton-after-error", results: [{ type: "error", error: { message: "constraint failed" } }] });
    }
    return response({
      baton: null,
      results: [
        { type: "ok", response: { type: "execute", result: {} } },
        { type: "ok", response: { type: "close" } },
      ],
    });
  });

  await assert.rejects(
    () => client.transaction(async (tx) => {
      await tx.execute("INSERT INTO animals (tag_number) VALUES (?)", ["DUPLICATE"]);
    }),
    /constraint failed/
  );
  assert.equal(calls[2].baton, "baton-after-error");
  assert.equal(calls[2].requests[0].stmt.sql, "ROLLBACK");
  assert.equal(calls[2].requests[1].type, "close");
});

test("rejects a transaction when the server reports a COMMIT error", async () => {
  let call = 0;
  const client = new TursoHttpClient(config, async (_url, init) => {
    call += 1;
    const request = JSON.parse(init.body);
    if (call === 1) {
      return response({
        baton: "tx-baton",
        results: [{ type: "ok", response: { type: "execute", result: {} } }],
      });
    }
    if (call === 2) {
      return response({
        baton: "tx-baton-2",
        results: [{ type: "ok", response: { type: "execute", result: {} } }],
      });
    }
    assert.equal(request.requests[0].stmt.sql, "COMMIT");
    return response({
      baton: null,
      results: [
        { type: "error", error: { message: "disk I/O error", code: "SQLITE_IOERR" } },
        { type: "ok", response: { type: "close" } },
      ],
    });
  });

  await assert.rejects(
    () => client.transaction(async (tx) => {
      await tx.execute("INSERT INTO animals (name) VALUES (?)", ["Gauri"]);
    }),
    /disk I\/O error/
  );
});

test("rejects a malformed transaction begin response without a baton", async () => {
  const client = new TursoHttpClient(config, async () => response({
    baton: null,
    results: [{ type: "ok", response: { type: "execute", result: {} } }],
  }));
  await assert.rejects(
    () => client.transaction(async () => "never"),
    /did not keep the transaction stream open/
  );
});

test("does not hide errors returned by the pipeline close operation", async () => {
  const client = new TursoHttpClient(config, async () => response({
    baton: null,
    results: [
      { type: "ok", response: { type: "execute", result: {} } },
      { type: "error", error: { message: "close failed", code: "HRANA_CLOSE" } },
    ],
  }));
  await assert.rejects(() => client.execute("SELECT 1"), /close failed/);
});
