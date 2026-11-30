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
  const [, first] = (await hashPassword("correct horse")).split(":");
  const [, second] = (await hashPassword("correct horse")).split(":");

  assert.notEqual(first, second);
});

test("every character of a long password counts", async () => {
  const hash = await hashPassword(`${"a".repeat(100)}1`);

  assert.equal(await passwordMatches(`${"a".repeat(100)}2`, hash), false);
});

test("a password stored earlier still matches", async () => {
  const stored =
    "218bfbaf12497ccbf8d278a1b4765c7d:5e8c0341660b68327d95872fa2145929a3f43e5226e880265e0f00afb6569d22";

  assert.equal(await passwordMatches("correct horse", stored), true);
});
