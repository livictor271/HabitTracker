import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { createApp } from "../src/app.js";
import { addDays } from "../src/dates.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("progress this week and this month", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Wednesday 2 December 2026 is "today". Its week started on Sunday the 29th.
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

  // Adds a habit on a date, after moving the clock to that day.
  async function addOn(date, name, days) {
    goTo(date);
    return (await call("POST", "/api/habits", { name, days })).body.habit;
  }

  // Checks the habit off on each date, moving the clock to each day.
  async function checkOffOn(habit, ...dates) {
    for (const date of dates) {
      goTo(date);
      const res = await call("PUT", `/api/habits/${habit.id}/checkins/${date}`);
      assert.equal(res.status, 200, `checking off on ${date}`);
    }
  }

  // How the first habit is going this week or this month.
  async function progressOf(by) {
    const { habits } = (await call("GET", `/api/progress?by=${by}`)).body;
    const { done, missed, remaining, slipping } = habits[0];
    return { done, missed, remaining, slipping };
  }

  // Gym on Mondays and Wednesdays from Monday 16 November, missed on the 25th,
  // and Read every day from Saturday the 28th, missed on the 30th. Neither is
  // checked off yet today.
  async function gymAndRead() {
    const gym = await addOn("2026-11-16", "Gym", [1, 3]);
    await checkOffOn(gym, "2026-11-16", "2026-11-18");
    await checkOffOn(gym, "2026-11-23", "2026-11-30");
    const read = await addOn("2026-11-28", "Read", everyDay);
    await checkOffOn(read, "2026-11-28", "2026-11-29", "2026-12-01");
    goTo(wednesday);
    return { gym, read };
  }

  test("shows how each of your habits is going this week", async () => {
    const { gym, read } = await gymAndRead();
    await other("POST", "/api/habits", { name: "Run", days: everyDay });
    const res = await call("GET", "/api/progress");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      by: "week",
      start: "2026-11-29",
      end: "2026-12-05",
      habits: [
        // 1 of 1, up from 1 of 2 last week. Today isn't checked off yet, so it
        // doesn't count either way, and it's the one due day left.
        { ...gym, done: 1, missed: 0, remaining: 1, slipping: false },
        // 2 of 3, down from 1 of 1 last week.
        { ...read, done: 2, missed: 1, remaining: 4, slipping: true },
      ],
    });
    const week = await call("GET", "/api/progress?by=week");
    assert.deepEqual(week.body, res.body);
  });

  test("shows how each habit is going this month", async () => {
    const { gym, read } = await gymAndRead();
    const res = await call("GET", "/api/progress?by=month");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      by: "month",
      start: "2026-12-01",
      end: "2026-12-31",
      habits: [
        // Nothing yet. Today and eight more Mondays and Wednesdays are to come.
        { ...gym, done: 0, missed: 0, remaining: 9, slipping: false },
        // 1 of 1, up from 2 of 3 in November.
        { ...read, done: 1, missed: 0, remaining: 30, slipping: false },
      ],
    });
  });

  test("today counts once it's checked off, and is missed once it's over", async () => {
    const read = await addOn(wednesday, "Read", everyDay);
    const progress = (done, missed, remaining) => ({
      done,
      missed,
      remaining,
      slipping: false,
    });

    assert.deepEqual(await progressOf("week"), progress(0, 0, 4));
    await checkOffOn(read, wednesday);
    assert.deepEqual(await progressOf("week"), progress(1, 0, 3));
    goTo("2026-12-03");
    assert.deepEqual(await progressOf("week"), progress(1, 0, 3));
    goTo("2026-12-04");
    assert.deepEqual(await progressOf("week"), progress(1, 1, 2));
  });

  test("counts the due days still to come, or none", async () => {
    // Mondays only, added after this week's Monday.
    await addOn(wednesday, "Gym", [1]);
    const nothingYet = { done: 0, missed: 0, slipping: false };

    assert.deepEqual(await progressOf("week"), { ...nothingYet, remaining: 0 });
    // The 7th, 14th, 21st and 28th.
    assert.deepEqual(await progressOf("month"), {
      ...nothingYet,
      remaining: 4,
    });
  });

  test("counts the days the calendar shows as done and missed", async () => {
    const gym = await addOn("2026-11-16", "Gym", [1, 3]);
    await checkOffOn(gym, "2026-11-16", "2026-11-23");
    // Tuesdays and Thursdays from Monday the 23rd, which still counts as done.
    await call("PUT", `/api/habits/${gym.id}`, { name: "Gym", days: [2, 4] });
    await checkOffOn(gym, "2026-11-24");
    // Archived from Wednesday the 25th to Monday the 30th.
    goTo("2026-11-25");
    await call("PUT", `/api/habits/${gym.id}/archive`);
    goTo("2026-11-30");
    await call("DELETE", `/api/habits/${gym.id}/archive`);
    goTo(wednesday);
    const month = await progressOf("month");

    // Missed on Tuesday the 1st, and today isn't due any more. Down from 2 of 3
    // last week, when Thursday the 26th was missed while archived.
    assert.deepEqual(await progressOf("week"), {
      done: 0,
      missed: 1,
      remaining: 1,
      slipping: true,
    });
    // Down from 3 of 5 in November. Tuesdays and Thursdays from the 3rd are
    // still to come.
    assert.deepEqual(month, {
      done: 0,
      missed: 1,
      remaining: 9,
      slipping: true,
    });
    const { done, missed } = month;
    assert.deepEqual({ done, missed }, await calendarCounts(gym, "2026-12"));
  });

  // How many days of a month the habit's calendar shows as done and as missed.
  async function calendarCounts(habit, month) {
    const path = `/api/habits/${habit.id}/calendar?month=${month}`;
    const { days } = (await call("GET", path)).body;
    const count = (status) =>
      days.filter((day) => day.status === status).length;
    return { done: count("done"), missed: count("missed") };
  }

  test("a habit is slipping when it's lower than last week", async () => {
    const [lastSun, lastMon, lastTue] = [
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
    ];
    const [sun, mon, tue] = ["2026-11-29", "2026-11-30", "2026-12-01"];
    // Due Sunday to Tuesday, so this week's due days are over by today. Added
    // on Sunday 22 November unless another date is given.
    async function add(name, checkOffs, date = lastSun) {
      const habit = await addOn(date, name, [0, 1, 2]);
      await checkOffOn(habit, ...checkOffs);
    }
    // 2 of 3 both weeks.
    await add("Same", [lastMon, lastTue, mon, tue]);
    // 3 of 3, then 2 of 3.
    await add("Lower", [lastSun, lastMon, lastTue, mon, tue]);
    // 1 of 3, then 2 of 3.
    await add("Higher", [lastSun, mon, tue]);
    // 3 of 3 last week, and due only later this week.
    const later = await addOn(lastSun, "Later", [4, 5, 6]);
    await checkOffOn(later, "2026-11-26", "2026-11-27", "2026-11-28");
    // 0 of 3, with no last week to compare with.
    await add("New", [], sun);
    goTo(wednesday);
    const { habits } = (await call("GET", "/api/progress")).body;

    assert.deepEqual(
      habits.map(({ name, slipping }) => [name, slipping]),
      [
        ["Same", false],
        ["Lower", true],
        ["Higher", false],
        ["Later", false],
        ["New", false],
      ],
    );
  });

  test("weeks start on Sunday and months on the 1st, where the user is", async () => {
    const { cookie } = await call("GET", "/api/me");
    // The first and last day of this week or month in New York, and in UTC.
    async function bounds(by) {
      const path = `/api/progress?by=${by}`;
      const here = (await call("GET", path)).body;
      const res = await fetch(server.url + path, {
        headers: { Cookie: cookie },
      });
      const inUtc = await res.json();
      return [here, inUtc].map(({ start, end }) => [start, end]);
    }

    // 11:30 PM on Saturday 28 November in New York, already Sunday in UTC.
    mock.timers.setTime(Date.parse("2026-11-29T04:30:00Z"));
    assert.deepEqual(await bounds("week"), [
      ["2026-11-22", "2026-11-28"],
      ["2026-11-29", "2026-12-05"],
    ]);
    // 11:30 PM on Monday 30 November in New York, already December in UTC.
    mock.timers.setTime(Date.parse("2026-12-01T04:30:00Z"));
    assert.deepEqual(await bounds("month"), [
      ["2026-11-01", "2026-11-30"],
      ["2026-12-01", "2026-12-31"],
    ]);
  });

  test("a habit counts from the day it was added where the user is", async () => {
    // 11:30 PM on Monday 30 November in New York, already Tuesday in UTC.
    mock.timers.setTime(Date.parse("2026-12-01T04:30:00Z"));
    await call("POST", "/api/habits", { name: "Read", days: everyDay });
    goTo(wednesday);

    // Missed on Monday and on Tuesday.
    assert.deepEqual(await progressOf("week"), {
      done: 0,
      missed: 2,
      remaining: 4,
      slipping: false,
    });
  });

  test("weeks and months carry on across the end of a year", async () => {
    const read = await addOn("2026-12-20", "Read", everyDay);
    // Every day from Sunday 20 December to Thursday the 31st.
    const december = Array.from({ length: 12 }, (_, i) =>
      addDays("2026-12-20", i),
    );
    await checkOffOn(read, ...december);
    // Missed on Friday 1 January. Today is Saturday the 2nd, so this week
    // started on Sunday 27 December.
    goTo("2027-01-02");
    const week = (await call("GET", "/api/progress")).body;
    const month = (await call("GET", "/api/progress?by=month")).body;

    assert.deepEqual([week.start, week.end], ["2026-12-27", "2027-01-02"]);
    // 5 of 6, down from 7 of 7.
    assert.deepEqual(week.habits, [
      { ...read, done: 5, missed: 1, remaining: 1, slipping: true },
    ]);
    assert.deepEqual([month.start, month.end], ["2027-01-01", "2027-01-31"]);
    // 0 of 1, down from 12 of 12 in December.
    assert.deepEqual(month.habits, [
      { ...read, done: 0, missed: 1, remaining: 30, slipping: true },
    ]);
  });

  test("leaves out archived habits", async () => {
    const read = await addOn(wednesday, "Read", everyDay);
    await call("PUT", `/api/habits/${read.id}/archive`);

    assert.deepEqual((await call("GET", "/api/progress")).body, {
      by: "week",
      start: "2026-11-29",
      end: "2026-12-05",
      habits: [],
    });
    await call("DELETE", `/api/habits/${read.id}/archive`);
    assert.equal((await call("GET", "/api/progress")).body.habits.length, 1);
  });

  for (const query of ["by=year", "by=", "by=Week", "by=week&by=month"]) {
    test(`refuses ${query}`, async () => {
      const res = await call("GET", `/api/progress?${query}`);

      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: "Pick week or month." });
    });
  }
});
