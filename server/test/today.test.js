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

describe("the Today list, checking off and undoing", { skip }, () => {
  // The clock stands at noon in New York on Monday 30 November 2026.
  const monday = "2026-11-30";
  const tuesday = "2026-12-01";
  const mondayNoon = Date.parse("2026-11-30T17:00:00Z");
  // 11:30 PM that Monday in New York, when it is already Tuesday in UTC.
  const mondayNight = Date.parse("2026-12-01T04:30:00Z");
  // Half past midnight on Tuesday in New York.
  const earlyTuesday = Date.parse("2026-12-01T05:30:00Z");
  const newYork = { "Time-Zone": "America/New_York" };
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  const outOfDate = { error: "This list is out of date. Load it again." };
  let server;
  let call;
  let other;

  before(async () => {
    // The unique index, which Mongoose builds in the background.
    await CheckIn.init();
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

  const list = async () => (await call("GET", "/api/today")).body;

  const checkOff = (habit, date = monday) =>
    call("PUT", `/api/habits/${habit.id}/checkins/${date}`);

  const undo = (habit, date = monday) =>
    call("DELETE", `/api/habits/${habit.id}/checkins/${date}`);

  test("lists the habits due today, with the user's date", async () => {
    const gym = await add("Gym", [1, 3]);
    await add("Swim", [2]);
    const read = await add("Read", everyDay);
    const res = await call("GET", "/api/today");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      date: monday,
      habits: [
        { ...gym, done: false, streak: 0 },
        { ...read, done: false, streak: 0 },
      ],
    });
  });

  test("has no habits when nothing is due", async () => {
    await add("Swim", [2]);

    assert.deepEqual(await list(), { date: monday, habits: [] });
  });

  test("lists the oldest habit first", async () => {
    await add("Read", [1]);
    // Added second, but an hour earlier by the clock.
    mock.timers.setTime(mondayNoon - 60 * 60 * 1000);
    await add("Gym", [1]);
    const names = (await list()).habits.map((habit) => habit.name);

    assert.deepEqual(names, ["Gym", "Read"]);
  });

  test("only lists your own habits", async () => {
    await add("Gym", [1]);
    await add("Run", [1], other);
    const theirs = (await other("GET", "/api/today")).body.habits;

    assert.deepEqual(
      (await list()).habits.map((habit) => habit.name),
      ["Gym"],
    );
    assert.deepEqual(
      theirs.map((habit) => habit.name),
      ["Run"],
    );
  });

  test("the date and the list follow the user's time zone", async () => {
    mock.timers.setTime(mondayNight);
    await add("Gym", [1]);
    await add("Swim", [2]);
    const { cookie } = await call("GET", "/api/me");
    async function listIn(zone) {
      const res = await fetch(`${server.url}/api/today`, {
        headers: { Cookie: cookie, ...(zone && { "Time-Zone": zone }) },
      });
      const { date, habits } = await res.json();
      return [date, ...habits.map((habit) => habit.name)];
    }

    assert.deepEqual(await listIn("America/New_York"), [monday, "Gym"]);
    assert.deepEqual(await listIn("Asia/Tokyo"), [tuesday, "Swim"]);
    assert.deepEqual(await listIn(), [tuesday, "Swim"]);
    assert.deepEqual(await listIn("Mars/Olympus"), [tuesday, "Swim"]);
  });

  test("checking off marks the habit done for today", async () => {
    const gym = await add("Gym", [1, 3]);
    const read = await add("Read", [1]);
    const res = await checkOff(gym);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      habit: { ...gym, done: true, streak: 1, earned: null },
    });
    assert.deepEqual((await list()).habits, [
      { ...gym, done: true, streak: 1 },
      { ...read, done: false, streak: 0 },
    ]);
  });

  test("stores the check-in under the user's date", async () => {
    mock.timers.setTime(mondayNight);
    const gym = await add("Gym", [1]);
    await checkOff(gym);
    const checkIns = await CheckIn.find();

    assert.equal(checkIns.length, 1);
    assert.equal(String(checkIns[0].habitId), gym.id);
    assert.equal(checkIns[0].date, monday);
  });

  test("checking off again changes nothing", async () => {
    const gym = await add("Gym", [1]);
    const first = await checkOff(gym);
    const second = await checkOff(gym);

    assert.equal(second.status, 200);
    assert.deepEqual(second.body, first.body);
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("a burst of taps makes one check-in", async () => {
    const gym = await add("Gym", [1]);
    const taps = await Promise.all(
      Array.from({ length: 8 }, () => checkOff(gym)),
    );

    assert.deepEqual(
      taps.map((res) => res.status),
      Array(8).fill(200),
    );
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("answers 500 when the check-in can't be saved", async (t) => {
    t.mock.method(console, "error", () => {});
    const gym = await add("Gym", [1]);
    t.mock.method(CheckIn, "create", async () => {
      throw new Error("database is down");
    });
    const res = await checkOff(gym);

    assert.equal(res.status, 500);
    assert.deepEqual(res.body, { error: "Something went wrong on our end." });
  });

  for (const date of ["2026-11-29", tuesday, "2026-11-3", "today"]) {
    test(`refuses to check off for ${date}`, async () => {
      const read = await add("Read", everyDay);
      const res = await checkOff(read, date);

      assert.equal(res.status, 409);
      assert.deepEqual(res.body, outOfDate);
      assert.equal(await CheckIn.countDocuments(), 0);
    });
  }

  test("refuses a habit that isn't due today", async () => {
    const swim = await add("Swim", [2]);
    const res = await checkOff(swim);

    assert.equal(res.status, 409);
    assert.deepEqual(res.body, outOfDate);
    assert.equal(await CheckIn.countDocuments(), 0);
  });

  test("a page left open overnight can't check off for the new day", async () => {
    const read = await add("Read", everyDay);
    await checkOff(read);
    mock.timers.setTime(earlyTuesday);

    assert.equal((await checkOff(read, monday)).status, 409);
    assert.deepEqual(await list(), {
      date: tuesday,
      habits: [{ ...read, done: false, streak: 1 }],
    });
    assert.equal((await checkOff(read, tuesday)).status, 200);
    assert.deepEqual(
      (await CheckIn.find().sort("date")).map((checkIn) => checkIn.date),
      [monday, tuesday],
    );
  });

  test("checks the date in the user's time zone", async () => {
    mock.timers.setTime(mondayNight);
    const gym = await add("Gym", [1]);
    const { cookie } = await call("GET", "/api/me");
    const withoutZone = (date) =>
      fetch(`${server.url}/api/habits/${gym.id}/checkins/${date}`, {
        method: "PUT",
        headers: { Cookie: cookie },
      });

    // Without a zone it is Tuesday, and Gym isn't due on Tuesdays.
    assert.equal((await withoutZone(monday)).status, 409);
    assert.equal((await withoutZone(tuesday)).status, 409);
    assert.equal((await checkOff(gym)).status, 200);
  });

  test("refuses a habit that isn't yours", async () => {
    const run = await add("Run", [1], other);
    const res = await checkOff(run);

    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "That habit isn't on your account." });
    assert.equal(await CheckIn.countDocuments(), 0);
  });

  test("undoing takes the check-off back", async () => {
    const gym = await add("Gym", [1]);
    await checkOff(gym);
    const res = await undo(gym);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { habit: { ...gym, done: false, streak: 0 } });
    assert.deepEqual((await list()).habits, [
      { ...gym, done: false, streak: 0 },
    ]);
    assert.equal(await CheckIn.countDocuments(), 0);
  });

  test("undoing twice, or with nothing to undo, changes nothing", async () => {
    const gym = await add("Gym", [1]);
    const nothing = await undo(gym);
    await checkOff(gym);
    await undo(gym);
    const again = await undo(gym);

    assert.equal(nothing.status, 200);
    assert.deepEqual(nothing.body, {
      habit: { ...gym, done: false, streak: 0 },
    });
    assert.deepEqual(again.body, nothing.body);
    assert.equal(await CheckIn.countDocuments(), 0);
  });

  test("undoing leaves other habits and other days alone", async () => {
    const read = await add("Read", everyDay);
    const gym = await add("Gym", [1, 2]);
    await checkOff(read);
    mock.timers.setTime(earlyTuesday);
    await checkOff(read, tuesday);
    await checkOff(gym, tuesday);
    await undo(read, tuesday);
    const left = await CheckIn.find().sort("date");

    assert.deepEqual(
      left.map((checkIn) => [String(checkIn.habitId), checkIn.date]),
      [
        [read.id, monday],
        [gym.id, tuesday],
      ],
    );
  });

  test("a page left open overnight can't undo the day before", async () => {
    const read = await add("Read", everyDay);
    await checkOff(read);
    mock.timers.setTime(earlyTuesday);
    const res = await undo(read, monday);

    assert.equal(res.status, 409);
    assert.deepEqual(res.body, outOfDate);
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  test("refuses to undo a habit that isn't due today", async () => {
    const swim = await add("Swim", [2]);
    const res = await undo(swim);

    assert.equal(res.status, 409);
    assert.deepEqual(res.body, outOfDate);
  });

  test("refuses to undo a habit that isn't yours", async () => {
    const run = await add("Run", [1], other);
    await other("PUT", `/api/habits/${run.id}/checkins/${monday}`);
    const res = await undo(run);

    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: "That habit isn't on your account." });
    assert.equal(await CheckIn.countDocuments(), 1);
  });

  for (const id of ["0".repeat(24), "nope", "abcdefghijkl", "%24gt"]) {
    test(`refuses ${id} as a habit`, async () => {
      const res = await checkOff({ id });

      assert.equal(res.status, 404);
      assert.equal((await undo({ id })).status, 404);
      assert.equal(await CheckIn.countDocuments(), 0);
    });
  }
});
