import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, passwordMatches } from "../src/password.js";

test("only the right password matches its hash", async () => {
  const hash = await hashPassword("correct horse");

  assert.equal(await passwordMatches("correct horse", hash), true);
  assert.equal(await passwordMatches("Correct horse", hash), false);
  assert.equal(await passwordMatches("", hash), false);
});

test("the same password hashes differently each time", async () => {
  assert.notEqual(
    await hashPassword("correct horse"),
    await hashPassword("correct horse"),
  );
});

test("every character of a long password counts", async () => {
  const hash = await hashPassword(`${"a".repeat(100)}1`);

  assert.equal(await passwordMatches(`${"a".repeat(100)}2`, hash), false);
});
