import assert from "node:assert/strict";
import { mock, test } from "node:test";
import express from "express";
import { errorHandler } from "../src/errors.js";
import { listen } from "./helpers.js";

async function respondTo(err) {
  const app = express();
  app.get("/", async () => {
    throw err;
  });
  app.use(errorHandler);

  const server = await listen(app);
  try {
    const res = await fetch(server.url);
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

test("an unexpected error is logged and its message stays on the server", async () => {
  const log = mock.method(console, "error", () => {});
  const err = new Error("connection string with a password in it");

  const { status, body } = await respondTo(err);

  assert.equal(status, 500);
  assert.deepEqual(body, { error: "Something went wrong on our end." });
  assert.equal(log.mock.calls[0].arguments[0], err);
  log.mock.restore();
});

test("an error with a 4xx status keeps its message", async () => {
  const err = Object.assign(new Error("Too large"), { status: 413 });

  assert.deepEqual(await respondTo(err), {
    status: 413,
    body: { error: "Too large" },
  });
});

test("a message that isn't for visitors stays on the server", async () => {
  const log = mock.method(console, "error", () => {});
  const err = Object.assign(new Error("no such file /srv/app/index.html"), {
    status: 404,
    expose: false,
  });

  assert.deepEqual(await respondTo(err), {
    status: 404,
    body: { error: "Something went wrong on our end." },
  });
  assert.equal(log.mock.calls[0].arguments[0], err);
  log.mock.restore();
});

test("a MongoDB error is logged without the document in its message", async () => {
  const log = mock.method(console, "error", () => {});
  const err = Object.assign(new Error("not authorized { passwordHash: ... }"), {
    name: "MongoServerError",
    codeName: "Unauthorized",
  });

  assert.equal((await respondTo(err)).status, 500);
  assert.deepEqual(log.mock.calls[0].arguments, [
    "MongoServerError: Unauthorized",
  ]);
  log.mock.restore();
});
