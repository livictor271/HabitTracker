import assert from "node:assert/strict";
import { mock, test } from "node:test";
import express from "express";
import { errorHandler } from "../src/errors.js";

async function respondTo(err) {
  const app = express();
  app.get("/", async () => {
    throw err;
  });
  app.use(errorHandler);

  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const res = await fetch(`http://localhost:${server.address().port}`);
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
