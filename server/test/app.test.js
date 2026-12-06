import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { brotliCompressSync } from "node:zlib";
import { createApp } from "../src/app.js";
import { connectTestDatabase, dropTestDatabase, listen } from "./helpers.js";

let server;

before(async () => {
  server = await listen(createApp({ sessionSecret: "test" }));
});

after(() => server.close());

async function health() {
  const res = await fetch(`${server.url}/api/health`);
  return [res.status, (await res.json()).database];
}

test("health says whether the database is there", async (t) => {
  assert.deepEqual(await health(), [503, "disconnected"]);

  const { skip } = await connectTestDatabase();
  if (skip) return t.skip(skip);
  try {
    assert.deepEqual(await health(), [200, "connected"]);
  } finally {
    await dropTestDatabase();
  }
  assert.deepEqual(await health(), [503, "disconnected"]);
});

test("an unknown API route is a JSON 404", async () => {
  const res = await fetch(`${server.url}/api/nope?x=1`);

  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), {
    error: "No route for GET /api/nope?x=1",
  });
});

test("an unknown API route is a JSON 404 when pages are served too", async (t) => {
  process.env.NODE_ENV = "production";
  t.after(() => delete process.env.NODE_ENV);
  const hosted = await listen(createApp({ sessionSecret: "test" }));
  t.after(() => hosted.close());
  const res = await fetch(`${hosted.url}/api/nope`);

  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "No route for GET /api/nope" });
});

test("browsers are told not to keep replies", async () => {
  const res = await fetch(`${server.url}/api/nope`);

  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("a body that isn't JSON is a 400 with a message", async () => {
  const res = await fetch(`${server.url}/api/anything`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{ not json",
  });

  assert.equal(res.status, 400);
  assert.equal(typeof (await res.json()).error, "string");
});

test("a compressed body is refused", async () => {
  const res = await fetch(`${server.url}/api/anything`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Encoding": "br" },
    body: brotliCompressSync("{}"),
  });

  assert.equal(res.status, 415);
});

test("visiting the API doesn't create a session", async () => {
  const res = await fetch(`${server.url}/api/nope`);

  assert.equal(res.headers.get("set-cookie"), null);
});
