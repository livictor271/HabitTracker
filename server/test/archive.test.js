import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { createApp } from "../src/app.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("archiving and restoring habits", { skip }, () => {
  // The clock stands at noon in New York on Monday 30 November 2026.
  const monday = "2026-11-30";
  const mondayNoon = Date.parse("2026-11-30T17:00:00Z");
  const newYork = { "Time-Zone": "America/New_York" };
  let server;
  let call;
  let other;

  before(async () => {
    mock.timers.enable({ apis: ["Date"], now: mondayNoon });
    server = await listen(createApp({ sessionSecret: "test" }));
    const password = "correct horse";
    call = visitor(server.url, newYork);
    await call("POST", "/api/signup", { email: "sam@example.com", password });
    other = visitor(server.url, newYork);
    await other("POST", "/api/signup", { email: "al@example.com", password });
  });

  beforeEach(async () => {
    mock.timers.setTime(mondayNoon);
    await Promise.all([Habit.deleteMany(), CheckIn.deleteMany()]);
  });

  after(async () => {
    mock.timers.reset();
    server.close();
    await dropTestDatabase();
  });

  async function add(name, days, who = call) {
    return (await who("POST", "/api/habits", { name, days })).body.habit;
  }

  const archive = (habit, who = call) =>
    who("PUT", `/api/habits/${habit.id}/archive`);

  const restore = (habit, who = call) =>
    who("DELETE", `/api/habits/${habit.id}/archive`);

  const list = async (who = call) =>
    (await who("GET", "/api/habits")).body.habits;

  const todayList = async () => (await call("GET", "/api/today")).body.habits;

  const checkOff = (habit) =>
    call("PUT", `/api/habits/${habit.id}/checkins/${monday}`);

  test("archiving takes a habit off the Today list", async () => {
    const gym = await add("Gym", [1]);
    const read = await add("Read", [1]);
    const res = await archive(gym);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      habit: { ...gym, archived: true, streak: 0, badges: [] },
    });
    assert.deepEqual(await todayList(), [{ ...read, done: false, streak: 0 }]);
  });

  test("the habit list keeps archived habits and says which they are", async () => {
    const gym = await add("Gym", [1]);
    const read = await add("Read", [2]);
    await archive(gym);

    assert.deepEqual(await list(), [
      { ...gym, archived: true, streak: 0, badges: [] },
      { ...read, archived: false, streak: 0, badges: [] },
    ]);
  });

  test("restoring puts a habit back with its check-offs", async () => {
    const gym = await add("Gym", [1]);
    await checkOff(gym);
    await archive(gym);
    const res = await restore(gym);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      habit: { ...gym, archived: false, streak: 1, badges: [] },
    });
    assert.deepEqual(await todayList(), [{ ...gym, done: true, streak: 1 }]);
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("archiving or restoring twice changes nothing", async () => {
    const gym = await add("Gym", [1]);
    const first = await archive(gym);
    const second = await archive(gym);
    await restore(gym);
    const restoredAgain = await restore(gym);

    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(restoredAgain.status, 200);
    assert.deepEqual(await list(), [
      { ...gym, archived: false, streak: 0, badges: [] },
    ]);
  });

  test("an archived habit can't be checked off or undone", async () => {
    const gym = await add("Gym", [1]);
    await checkOff(gym);
    await archive(gym);
    const tap = await checkOff(gym);
    const undo = await call(
      "DELETE",
      `/api/habits/${gym.id}/checkins/${monday}`,
    );

    assert.equal(tap.status, 409);
    assert.equal(undo.status, 409);
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("refuses a habit that isn't yours", async () => {
    const run = await add("Run", [1], other);
    const archived = await archive(run);
    await archive(run, other);
    const restored = await restore(run);

    assert.equal(archived.status, 404);
    assert.deepEqual(archived.body, {
      error: "That habit isn't on your account.",
    });
    assert.equal(restored.status, 404);
    assert.deepEqual(await list(other), [
      { ...run, archived: true, streak: 0, badges: [] },
    ]);
  });

  for (const id of ["0".repeat(24), "nope", "abcdefghijkl"]) {
    test(`refuses ${id} as a habit`, async () => {
      assert.equal((await archive({ id })).status, 404);
      assert.equal((await restore({ id })).status, 404);
    });
  }

  test("a habit saved before archiving existed isn't archived", async () => {
    const gym = await add("Gym", [1]);
    await Habit.updateOne({ _id: gym.id }, { $unset: { archived: 1 } });

    assert.equal((await Habit.collection.findOne()).archived, undefined);
    assert.deepEqual(await list(), [
      { ...gym, archived: false, streak: 0, badges: [] },
    ]);
    assert.deepEqual(await todayList(), [{ ...gym, done: false, streak: 0 }]);
  });
});
