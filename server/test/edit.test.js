import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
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

describe("listing and editing habits", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Noon in New York on Monday 30 November 2026, for the tests that need a day.
  const monday = "2026-11-30";
  const mondayNoon = Date.parse("2026-11-30T17:00:00Z");
  let server;
  let call;
  let other;
  let user;

  before(async () => {
    server = await listen(createApp({ sessionSecret: "test" }));
    const password = "correct horse";
    call = visitor(server.url);
    const sam = { email: "sam@example.com", password };
    ({ user } = (await call("POST", "/api/signup", sam)).body);
    other = visitor(server.url);
    await other("POST", "/api/signup", { email: "al@example.com", password });
  });

  beforeEach(async () => {
    await Promise.all([Habit.deleteMany(), CheckIn.deleteMany()]);
  });

  after(async () => {
    server.close();
    await dropTestDatabase();
  });

  async function add(name, days, who = call) {
    return (await who("POST", "/api/habits", { name, days })).body.habit;
  }

  const list = async (who = call) => (await who("GET", "/api/habits")).body;

  const namesOf = ({ habits }) => habits.map((habit) => habit.name);

  const edit = (habit, body) => call("PUT", `/api/habits/${habit.id}`, body);

  const stored = async (habit) => (await Habit.findById(habit.id)).toJSON();

  test("lists every habit on the account, due today or not", async () => {
    const gym = await add("Gym", [1, 3]);
    const read = await add("Read", everyDay);
    const res = await call("GET", "/api/habits");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      habits: [
        { ...gym, archived: false, streak: 0, badges: [] },
        { ...read, archived: false, streak: 0, badges: [] },
      ],
    });
  });

  test("has no habits on a new account", async () => {
    assert.deepEqual(await list(), { habits: [] });
  });

  test("lists the oldest habit first", async (t) => {
    await add("Read", [1]);
    // Added second, but an hour earlier by the clock.
    const anHourAgo = Date.now() - 60 * 60 * 1000;
    t.mock.timers.enable({ apis: ["Date"], now: anHourAgo });
    await add("Gym", [1]);

    assert.deepEqual(namesOf(await list()), ["Gym", "Read"]);
  });

  test("only lists your own habits", async () => {
    await add("Gym", [1]);
    await add("Run", [1], other);

    assert.deepEqual(namesOf(await list()), ["Gym"]);
    assert.deepEqual(namesOf(await list(other)), ["Run"]);
  });

  test("editing changes the name and the days", async () => {
    const gym = await add("Gym", [1, 3]);
    const res = await edit(gym, { name: " Run ", days: [5, 2, 2] });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      habit: {
        id: gym.id,
        name: "Run",
        days: [2, 5],
        category: null,
        reminder: null,
      },
    });
    assert.deepEqual(await list(), {
      habits: [{ ...res.body.habit, archived: false, streak: 0, badges: [] }],
    });
  });

  test("an edited habit keeps its place in the list", async () => {
    const gym = await add("Gym", [1]);
    const read = await add("Read", [1]);
    await edit(gym, { name: "Run", days: [1] });
    const ids = (await list()).habits.map((habit) => habit.id);

    assert.deepEqual(ids, [gym.id, read.id]);
  });

  const notHabits = [
    ["an empty name", { name: " ", days: [1] }, "name"],
    ["a name of 61 characters", { name: "x".repeat(61), days: [1] }, "name"],
    ["no name", { days: [1] }, "name"],
    ["no days", { name: "Run" }, "days"],
    ["an empty list of days", { name: "Run", days: [] }, "days"],
    ["day names", { name: "Run", days: ["mon"] }, "days"],
  ];
  for (const [what, body, field] of notHabits) {
    test(`editing refuses ${what}`, async () => {
      const gym = await add("Gym", [1, 3]);
      const res = await edit(gym, body);

      assert.equal(res.status, 400);
      assert.equal(res.body.error, "Some fields need fixing.");
      assert.deepEqual(Object.keys(res.body.fields), [field]);
      assert.deepEqual(await stored(gym), gym);
    });
  }

  test("editing reports both fields when nothing is sent", async () => {
    const gym = await add("Gym", [1]);
    const { cookie } = await call("GET", "/api/me");
    const res = await fetch(`${server.url}/api/habits/${gym.id}`, {
      method: "PUT",
      headers: { Cookie: cookie },
    });

    assert.equal(res.status, 400);
    assert.deepEqual((await res.json()).fields, {
      name: "Give the habit a name.",
      days: "Pick at least one day.",
    });
  });

  test("editing refuses a habit that isn't yours", async () => {
    const run = await add("Run", [1], other);
    const res = await edit(run, { name: "Mine now", days: [2] });

    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "That habit isn't on your account." });
    assert.deepEqual(await stored(run), run);
  });

  for (const id of ["0".repeat(24), "nope", "abcdefghijkl"]) {
    test(`editing refuses ${id} as a habit`, async () => {
      const res = await edit({ id }, { name: "Run", days: [1] });

      assert.equal(res.status, 404);
    });
  }

  test("editing can't give a habit another owner or id", async () => {
    const gym = await add("Gym", [1]);
    const elsewhere = "0".repeat(24);
    const extras = { userId: elsewhere, _id: elsewhere, id: elsewhere };
    await edit(gym, { name: "Run", days: [1], ...extras });
    const habit = await Habit.findById(gym.id);

    assert.equal(habit.name, "Run");
    assert.equal(String(habit.userId), user.id);
  });

  test("editing keeps the habit's check-ins", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: mondayNoon });
    const read = await add("Read", everyDay);
    await call("PUT", `/api/habits/${read.id}/checkins/${monday}`);
    await edit(read, { name: "Read a chapter", days: everyDay });
    const today = (await call("GET", "/api/today")).body;

    assert.deepEqual(today.habits, [
      {
        id: read.id,
        name: "Read a chapter",
        days: everyDay,
        category: null,
        reminder: null,
        done: true,
        streak: 1,
      },
    ]);
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("new days count from today", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: mondayNoon });
    const gym = await add("Gym", [2]);
    const dueToday = async () =>
      (await call("GET", "/api/today")).body.habits.length;

    assert.equal(await dueToday(), 0);
    await edit(gym, { name: "Gym", days: [1, 2] });
    assert.equal(await dueToday(), 1);
    await edit(gym, { name: "Gym", days: [2] });
    assert.equal(await dueToday(), 0);
  });

  test("edits made at the same moment all go through", async () => {
    const gym = await add("Gym", [1]);
    const replies = await Promise.all(
      everyDay.map((day) => edit(gym, { name: `Gym ${day}`, days: [day] })),
    );
    const { name, days } = await stored(gym);

    assert.deepEqual(
      replies.map((res) => res.status),
      Array(7).fill(200),
    );
    assert.equal(name, `Gym ${days[0]}`);
  });
});
