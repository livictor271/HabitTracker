import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { createApp } from "../src/app.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import { countStreak } from "../src/streaks.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const everyDay = [0, 1, 2, 3, 4, 5, 6];
// Monday 30 November 2026 is "today", and the days around it.
const lastMonday = "2026-11-23";
const lastWednesday = "2026-11-25";
const saturday = "2026-11-28";
const sunday = "2026-11-29";
const monday = "2026-11-30";
const tuesday = "2026-12-01";

describe("counting a streak", () => {
  // A habit with the days it has now and the ones it had before edits.
  const habit = (days, pastDays = []) => ({ days, pastDays });
  const count = (theHabit, checkedOff, date) =>
    countStreak(theHabit, new Set(checkedOff), date);

  test("counts the due days in a row that were checked off", () => {
    assert.equal(count(habit(everyDay), [saturday, sunday, monday], monday), 3);
  });

  test("skips the days a habit isn't due", () => {
    const gym = habit([1, 3]);
    const checkedOff = [lastMonday, lastWednesday, monday];

    assert.equal(count(gym, checkedOff, monday), 3);
    assert.equal(count(gym, checkedOff, tuesday), 3);
  });

  test("today counts once it's checked off, and can't end a streak before", () => {
    const read = habit(everyDay);

    assert.equal(count(read, [saturday, sunday], monday), 2);
    assert.equal(count(read, [saturday, sunday, monday], monday), 3);
  });

  test("a due day that wasn't checked off ends the streak", () => {
    const read = habit(everyDay);
    const gym = habit([1, 3]);

    // Missed on Saturday the 28th.
    assert.equal(count(read, ["2026-11-27", sunday, monday], monday), 2);
    // Missed on Sunday, and not checked off yet on Monday.
    assert.equal(count(read, [saturday], monday), 0);
    // Gym was missed on Wednesday the 25th.
    assert.equal(count(gym, [lastMonday, monday], "2026-12-02"), 1);
  });

  test("is 0 with nothing checked off", () => {
    assert.equal(count(habit(everyDay), [], monday), 0);
    assert.equal(count(habit([1]), [], monday), 0);
  });

  test("a check-off on a day the habit wasn't due adds nothing", () => {
    const gym = habit([1]);

    assert.equal(count(gym, [lastMonday, sunday, monday], monday), 2);
  });

  test("check-offs after today don't count", () => {
    assert.equal(count(habit(everyDay), [monday, tuesday], monday), 1);
  });

  test("earlier days go by the days the habit had then", () => {
    // Wednesdays until the 23rd, Mondays until the 30th, every day since.
    const changed = habit(everyDay, [
      { days: [3], until: lastMonday },
      { days: [1], until: monday },
    ]);
    // Mondays and Wednesdays until the 30th, so the 25th was missed.
    const dropped = habit([1], [{ days: [1, 3], until: monday }]);

    assert.equal(count(changed, ["2026-11-18", lastMonday, monday], monday), 3);
    assert.equal(count(dropped, [lastMonday, monday], monday), 1);
  });

  test("counts across the ends of months and years, and leap days", () => {
    const read = habit(everyDay);
    const newYear = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
    const leapDay = ["2028-02-28", "2028-02-29", "2028-03-01"];

    assert.equal(count(read, newYear, "2027-01-02"), 4);
    assert.equal(count(read, leapDay, "2028-03-01"), 3);
  });
});

const { skip } = await connectTestDatabase();

describe("streaks on the Today list and the habit list", { skip }, () => {
  // Half past midnight on Tuesday 1 December in New York.
  const earlyTuesday = Date.parse("2026-12-01T05:30:00Z");
  let server;
  let call;

  // Moves the clock to noon in New York on a date.
  const goTo = (date) => mock.timers.setTime(Date.parse(`${date}T17:00:00Z`));

  before(async () => {
    mock.timers.enable({ apis: ["Date"] });
    goTo(monday);
    server = await listen(createApp({ sessionSecret: "test" }));
    call = visitor(server.url, { "Time-Zone": "America/New_York" });
    const sam = { email: "sam@example.com", password: "correct horse" };
    await call("POST", "/api/signup", sam);
  });

  beforeEach(async () => {
    goTo(monday);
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

  const setDays = (habit, days) =>
    call("PUT", `/api/habits/${habit.id}`, { name: habit.name, days });

  // Each habit's streak by name, from the Today list or the habit list.
  async function streaks(path) {
    const { habits } = (await call("GET", path)).body;
    return Object.fromEntries(habits.map(({ name, streak }) => [name, streak]));
  }

  test("both lists show each habit's streak", async () => {
    goTo(saturday);
    const read = await add("Read", everyDay);
    const gym = await add("Gym", [1, 3]);
    const swim = await add("Swim", [2]);
    for (const date of [saturday, sunday, monday]) await checkOffOn(date, read);
    await checkOffOn(monday, gym);

    assert.deepEqual((await call("GET", "/api/today")).body.habits, [
      { ...read, done: true, streak: 3 },
      { ...gym, done: true, streak: 1 },
    ]);
    assert.deepEqual((await call("GET", "/api/habits")).body.habits, [
      { ...read, archived: false, streak: 3, badges: [] },
      { ...gym, archived: false, streak: 1, badges: [] },
      { ...swim, archived: false, streak: 0, badges: [] },
    ]);
  });

  test("checking off and undoing send back the new streak", async () => {
    goTo(sunday);
    const read = await add("Read", everyDay);
    await checkOffOn(sunday, read);
    const done = await checkOffOn(monday, read);
    const undone = await call(
      "DELETE",
      `/api/habits/${read.id}/checkins/${monday}`,
    );

    assert.deepEqual(done.body, {
      habit: { ...read, done: true, streak: 2, earned: null },
    });
    assert.deepEqual(undone.body, {
      habit: { ...read, done: false, streak: 1 },
    });
  });

  test("today can't end a streak until it's over", async () => {
    goTo(saturday);
    const read = await add("Read", everyDay);
    await checkOffOn(saturday, read);
    await checkOffOn(sunday, read);
    goTo(monday);

    assert.deepEqual(await streaks("/api/today"), { Read: 2 });
    // Monday is over in New York, and Read wasn't checked off.
    mock.timers.setTime(earlyTuesday);
    assert.deepEqual(await streaks("/api/today"), { Read: 0 });
    assert.deepEqual(await streaks("/api/habits"), { Read: 0 });
  });

  test("adding a day doesn't turn earlier days into misses", async () => {
    goTo(lastMonday);
    const gym = await add("Gym", [1]);
    await checkOffOn(lastMonday, gym);
    await checkOffOn(monday, gym);
    await setDays(gym, [1, 2, 3, 4, 5]);

    assert.deepEqual(await streaks("/api/habits"), { Gym: 2 });
    assert.equal((await checkOffOn(tuesday, gym)).body.habit.streak, 3);
  });

  test("dropping a missed day doesn't mend a streak", async () => {
    goTo(lastMonday);
    const gym = await add("Gym", [1, 3]);
    await checkOffOn(lastMonday, gym);
    // Wednesday the 25th is missed.
    await checkOffOn(monday, gym);
    await setDays(gym, [1]);

    assert.deepEqual(await streaks("/api/habits"), { Gym: 1 });
    goTo(tuesday);
    assert.deepEqual(await streaks("/api/habits"), { Gym: 1 });
  });

  test("only the first change of days in a day keeps the old ones", async () => {
    goTo(lastMonday);
    const gym = await add("Gym", [1]);
    await checkOffOn(lastMonday, gym);
    await checkOffOn(monday, gym);
    await setDays(gym, [1, 2]);
    await setDays(gym, [1, 2, 3]);
    // A new name with the same days keeps nothing either.
    const weights = { ...gym, name: "Weights" };
    await setDays(weights, [1, 2, 3]);
    const pastDays = async () => (await Habit.findById(gym.id).lean()).pastDays;

    assert.deepEqual(await pastDays(), [{ days: [1], until: monday }]);
    assert.deepEqual(await streaks("/api/habits"), { Weights: 2 });
    goTo(tuesday);
    await setDays(weights, [2]);
    assert.deepEqual(await pastDays(), [
      { days: [1], until: monday },
      { days: [1, 2, 3], until: tuesday },
    ]);
  });

  test("days a habit spends archived count as missed", async () => {
    goTo(saturday);
    const read = await add("Read", everyDay);
    await checkOffOn(saturday, read);
    await checkOffOn(sunday, read);
    const archived = await call("PUT", `/api/habits/${read.id}/archive`);
    goTo(tuesday);
    const restored = await call("DELETE", `/api/habits/${read.id}/archive`);

    assert.equal(archived.body.habit.streak, 2);
    assert.deepEqual(restored.body, {
      habit: { ...read, archived: false, streak: 0, badges: [] },
    });
    assert.equal((await checkOffOn(tuesday, read)).body.habit.streak, 1);
  });

  test("a habit saved before streaks existed has one too", async () => {
    goTo(sunday);
    const read = await add("Read", everyDay);
    await checkOffOn(sunday, read);
    await checkOffOn(monday, read);
    await Habit.updateOne({ _id: read.id }, { $unset: { pastDays: 1 } });

    assert.equal((await Habit.collection.findOne()).pastDays, undefined);
    assert.deepEqual(await streaks("/api/today"), { Read: 2 });
    assert.equal((await setDays(read, [1])).status, 200);
    assert.deepEqual(await streaks("/api/habits"), { Read: 2 });
  });
});
