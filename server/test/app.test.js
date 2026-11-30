import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";

let server;
let url;

before(async () => {
  server = createApp({ sessionSecret: "test" }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://localhost:${server.address().port}`;
});

after(() => server.close());

test("health reports 503 while the database is disconnected", async () => {
  const res = await fetch(`${url}/api/health`);

  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { database: "disconnected" });
});

test("an unknown API route is a JSON 404", async () => {
  const res = await fetch(`${url}/api/nope?x=1`);

  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), {
    error: "No route for GET /api/nope?x=1",
  });
});

test("a body that isn't JSON is a 400 with a message", async () => {
  const res = await fetch(`${url}/api/anything`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{ not json",
  });

  assert.equal(res.status, 400);
  assert.equal(typeof (await res.json()).error, "string");
});

test("visiting the API doesn't create a session", async () => {
  const res = await fetch(`${url}/api/nope`);

  assert.equal(res.headers.get("set-cookie"), null);
});
