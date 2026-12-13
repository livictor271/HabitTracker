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

describe("a habit's calendar", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Wednesday 2 December 2026 is "today", and the days before it.
  const lastMonday = "2026-11-23";
  const monday = "2026-11-30";
  const tuesday = "2026-12-01";
  const wednesday = "2026-12-02";
  let server;
  let call;
  let other;

  // Moves the clock to noon in New York on a date.
  const goTo = (date) => mock.timers.setTime(Date.parse(`${date}T17:00:00Z`));

  before(async () => {
    mock.timers.enable({ apis: ["Date"] });
    goTo(wednesday);
    server = await listen(createApp({ sessionSecret: "test" }));
    const password = "correct horse";
    const newYork = { "Time-Zone": "America/New_York" };
    call = visitor(server.url, newYork);
    await call("POST", "/api/signup", { email: "sam@example.com", password });
    other = visitor(server.url, newYork);
    await other("POST", "/api/signup", { email: "al@example.com", password });
  });

  beforeEach(async () => {
    goTo(wednesday);
    await Promise.all([Habit.deleteMany(), CheckIn.deleteMany()]);
  });

  after(async () => {
    mock.timers.reset();
    server.close();
    await dropTestDatabase();
  });

  async function add(name, days) {
    return (await call("POST", "/api/habits", { name, days })).body.habit;
  }

  // Checks the habit off on a date, after moving the clock to that day.
  async function checkOffOn(date, habit) {
    goTo(date);
    return call("PUT", `/api/habits/${habit.id}/checkins/${date}`);
  }

  const calendar = (habit, month) =>
    call("GET", `/api/habits/${habit.id}/calendar?month=${month}`);

  // Each date's status in a month, by date.
  async function statuses(habit, month) {
    const { days } = (await calendar(habit, month)).body;
    return Object.fromEntries(days.map(({ date, status }) => [date, status]));
  }

  test("shows a month day by day", async () => {
    goTo(lastMonday);
    const gym = await add("Gym", [1, 3]);
    await checkOffOn(lastMonday, gym);
    await checkOffOn(monday, gym);
    goTo(wednesday);
    const res = await calendar(gym, "2026-11");
    const { days, ...rest } = res.body;

    assert.equal(res.status, 200);
    assert.deepEqual(rest, {
      habit: { ...gym, archived: false, streak: 1, badges: [] },
      month: "2026-11",
      today: wednesday,
      previous: null,
      next: "2026-12",
    });
    assert.equal(days.length, 30);
    // Nothing before the 23rd, when Gym was added.
    assert.ok(days.slice(0, 22).every((day) => day.status === null));
    assert.deepEqual(days.slice(22), [
      { date: "2026-11-23", status: "done" },
      { date: "2026-11-24", status: "rest" },
      { date: "2026-11-25", status: "missed" },
      { date: "2026-11-26", status: "rest" },
      { date: "2026-11-27", status: "rest" },
      { date: "2026-11-28", status: "rest" },
      { date: "2026-11-29", status: "rest" },
      { date: "2026-11-30", status: "done" },
    ]);
  });

  test("starts at this month, where today is due until it's checked off", async () => {
    goTo(monday);
    const gym = await add("Gym", [1, 3]);
    goTo(wednesday);
    const res = await call("GET", `/api/habits/${gym.id}/calendar`);
    const { month, previous, next, days } = res.body;

    assert.deepEqual([month, previous, next], ["2026-12", "2026-11", null]);
    assert.equal(days.length, 31);
    assert.deepEqual(
      days.slice(0, 2).map((day) => day.status),
      ["rest", "due"],
    );
    // Nothing after today.
    assert.ok(days.slice(2).every((day) => day.status === null));
    await checkOffOn(wednesday, gym);
    assert.equal((await statuses(gym, "2026-12"))[wednesday], "done");
  });

  test("months after this one or before the habit have nothing to show", async () => {
    const gym = await add("Gym", [1, 3]);
    const january = (await calendar(gym, "2027-01")).body;
    const october = (await calendar(gym, "2026-10")).body;

    assert.ok(january.days.every((day) => day.status === null));
    assert.deepEqual([january.previous, january.next], ["2026-12", null]);
    assert.ok(october.days.every((day) => day.status === null));
    assert.deepEqual([october.previous, october.next], [null, "2026-11"]);
  });

  test("each day goes by the days the habit had then", async () => {
    goTo(lastMonday);
    const gym = await add("Gym", [1, 3]);
    goTo(tuesday);
    await call("PUT", `/api/habits/${gym.id}`, { name: "Gym", days: [2] });
    goTo(wednesday);
    const november = await statuses(gym, "2026-11");
    const december = await statuses(gym, "2026-12");

    // Mondays and Wednesdays until the edit, Tuesdays since.
    assert.equal(november["2026-11-25"], "missed");
    assert.equal(november[monday], "missed");
    assert.equal(december[tuesday], "missed");
    assert.equal(december[wednesday], "rest");
  });

  test("a check-off shows on a day the habit is no longer due", async () => {
    const read = await add("Read", everyDay);
    await checkOffOn(wednesday, read);
    await call("PUT", `/api/habits/${read.id}`, { name: "Read", days: [1] });

    assert.equal((await statuses(read, "2026-12"))[wednesday], "done");
  });

  test("an archived habit keeps its calendar", async () => {
    goTo(monday);
    const read = await add("Read", everyDay);
    await checkOffOn(monday, read);
    await call("PUT", `/api/habits/${read.id}/archive`);
    goTo(wednesday);
    const res = await calendar(read, "2026-12");

    assert.equal(res.status, 200);
    assert.equal(res.body.habit.archived, true);
    // Like the streak, the due days it spends archived count as missed. Today
    // isn't due, because it isn't on the Today list.
    assert.deepEqual(
      res.body.days.slice(0, 2).map((day) => day.status),
      ["missed", null],
    );
    assert.equal((await statuses(read, "2026-11"))[monday], "done");
  });

  test("a habit starts on the day it was added where the user is", async () => {
    // 11:30 PM on Monday 30 November in New York, already Tuesday in UTC.
    mock.timers.setTime(Date.parse("2026-12-01T04:30:00Z"));
    const read = await add("Read", everyDay);
    goTo(wednesday);
    const { cookie } = await call("GET", "/api/me");
    const url = `${server.url}/api/habits/${read.id}/calendar?month=2026-11`;
    const res = await fetch(url, { headers: { Cookie: cookie } });
    const inUtc = await res.json();

    assert.equal((await statuses(read, "2026-11"))[monday], "missed");
    assert.equal(inUtc.days.at(-1).status, null);
    assert.equal(inUtc.previous, null);
  });

  const notMonths = [
    ...["month=2026-13", "month=2026-1", "month=december", "month="],
    ...["month=2026-12-01", "month=0050-01", "month=2026-11&month=2026-12"],
  ];
  for (const query of notMonths) {
    test(`refuses ${query}`, async () => {
      const gym = await add("Gym", [1]);
      const res = await call("GET", `/api/habits/${gym.id}/calendar?${query}`);

      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: "A month looks like 2026-11." });
    });
  }

  test("refuses a habit that isn't yours", async () => {
    const run = (await other("POST", "/api/habits", { name: "Run", days: [1] }))
      .body.habit;
    const res = await calendar(run, "2026-12");

    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "That habit isn't on your account." });
  });

  for (const id of ["0".repeat(24), "nope", "abcdefghijkl"]) {
    test(`refuses ${id} as a habit`, async () => {
      assert.equal((await calendar({ id }, "2026-12")).status, 404);
    });
  }
});
