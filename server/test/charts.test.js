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

describe("weekly and monthly charts", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Wednesday 2 December 2026 is "today". Its week started on Sunday the 29th.
  const wednesday = "2026-12-02";
  let server;
  let call;
  let other;

  // Moves the clock to noon in New York on a date.
  const goTo = (date) => mock.timers.setTime(Date.parse(`${date}T17:00:00Z`));
  const period = (start, done, missed) => ({ start, done, missed });
  // Weeks or months with nothing to count.
  const empty = (...starts) => starts.map((start) => period(start, 0, 0));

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

  // The first habit's weeks or months.
  async function periods(by) {
    const { habits } = (await call("GET", `/api/charts?by=${by}`)).body;
    return habits[0].periods;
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

  test("shows how each of your habits went week by week", async () => {
    const { gym, read } = await gymAndRead();
    await other("POST", "/api/habits", { name: "Run", days: everyDay });
    const res = await call("GET", "/api/charts");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      by: "week",
      habits: [
        {
          ...gym,
          periods: [
            ...empty("2026-10-25", "2026-11-01", "2026-11-08"),
            period("2026-11-15", 2, 0),
            period("2026-11-22", 1, 1),
            // Today isn't checked off yet, so it doesn't count either way.
            period("2026-11-29", 1, 0),
          ],
        },
        {
          ...read,
          periods: [
            ...empty("2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15"),
            // Nothing before Saturday, when it was added.
            period("2026-11-22", 1, 0),
            period("2026-11-29", 2, 1),
          ],
        },
      ],
    });
    assert.deepEqual((await call("GET", "/api/charts?by=week")).body, res.body);
  });

  test("shows how each habit went month by month", async () => {
    const { gym, read } = await gymAndRead();
    const beforeNovember = empty(
      ...["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"],
    );
    const res = await call("GET", "/api/charts?by=month");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      by: "month",
      habits: [
        {
          ...gym,
          periods: [
            ...beforeNovember,
            period("2026-11-01", 4, 1),
            period("2026-12-01", 0, 0),
          ],
        },
        {
          ...read,
          periods: [
            ...beforeNovember,
            period("2026-11-01", 2, 1),
            period("2026-12-01", 1, 0),
          ],
        },
      ],
    });
  });

  test("today counts once it's checked off, and is missed once it's over", async () => {
    const read = await addOn(wednesday, "Read", everyDay);
    const thisWeek = async () => (await periods("week")).at(-1);

    assert.deepEqual(await thisWeek(), period("2026-11-29", 0, 0));
    await checkOffOn(read, wednesday);
    assert.deepEqual(await thisWeek(), period("2026-11-29", 1, 0));
    goTo("2026-12-03");
    assert.deepEqual(await thisWeek(), period("2026-11-29", 1, 0));
    goTo("2026-12-04");
    assert.deepEqual(await thisWeek(), period("2026-11-29", 1, 1));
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
    const months = (await periods("month")).slice(4);

    assert.deepEqual((await periods("week")).slice(3), [
      // Missed on Wednesday the 18th.
      period("2026-11-15", 1, 1),
      // Missed on Thursday the 26th, while archived.
      period("2026-11-22", 2, 1),
      // Missed on Tuesday the 1st. Today isn't due any more.
      period("2026-11-29", 0, 1),
    ]);
    assert.deepEqual(months, [
      period("2026-11-01", 3, 2),
      period("2026-12-01", 0, 1),
    ]);
    assert.deepEqual(months, [
      { start: "2026-11-01", ...(await calendarCounts(gym, "2026-11")) },
      { start: "2026-12-01", ...(await calendarCounts(gym, "2026-12")) },
    ]);
  });

  // How many days of a month the habit's calendar shows as done and as missed.
  async function calendarCounts(habit, month) {
    const path = `/api/habits/${habit.id}/calendar?month=${month}`;
    const { days } = (await call("GET", path)).body;
    const count = (status) =>
      days.filter((day) => day.status === status).length;
    return { done: count("done"), missed: count("missed") };
  }

  test("weeks start on Sunday and months on the 1st, where the user is", async () => {
    await addOn("2026-11-01", "Read", everyDay);
    const { cookie } = await call("GET", "/api/me");
    // When the last week or month starts in New York, and in UTC.
    async function lastStarts(by) {
      const path = `/api/charts?by=${by}`;
      const here = (await call("GET", path)).body;
      const res = await fetch(server.url + path, {
        headers: { Cookie: cookie },
      });
      const inUtc = await res.json();
      return [here, inUtc].map((body) => body.habits[0].periods.at(-1).start);
    }

    // 11:30 PM on Saturday 28 November in New York, already Sunday in UTC.
    mock.timers.setTime(Date.parse("2026-11-29T04:30:00Z"));
    assert.deepEqual(await lastStarts("week"), ["2026-11-22", "2026-11-29"]);
    // 11:30 PM on Monday 30 November in New York, already December in UTC.
    mock.timers.setTime(Date.parse("2026-12-01T04:30:00Z"));
    assert.deepEqual(await lastStarts("month"), ["2026-11-01", "2026-12-01"]);
  });

  test("a habit counts from the day it was added where the user is", async () => {
    // 11:30 PM on Monday 30 November in New York, already Tuesday in UTC.
    mock.timers.setTime(Date.parse("2026-12-01T04:30:00Z"));
    await call("POST", "/api/habits", { name: "Read", days: everyDay });
    goTo(wednesday);
    const thisWeek = (await periods("week")).at(-1);

    // Missed on Monday and on Tuesday.
    assert.deepEqual(thisWeek, period("2026-11-29", 0, 2));
  });

  test("weeks and months carry on across the end of a year", async () => {
    await addOn("2026-12-20", "Read", everyDay);
    // A Saturday, so its week started on Sunday 27 December.
    goTo("2027-01-02");
    const starts = async (by) => (await periods(by)).map(({ start }) => start);

    assert.deepEqual(await starts("week"), [
      ...["2026-11-22", "2026-11-29", "2026-12-06"],
      ...["2026-12-13", "2026-12-20", "2026-12-27"],
    ]);
    assert.deepEqual(await starts("month"), [
      ...["2026-08-01", "2026-09-01", "2026-10-01"],
      ...["2026-11-01", "2026-12-01", "2027-01-01"],
    ]);
  });

  test("leaves out archived habits", async () => {
    const read = await addOn(wednesday, "Read", everyDay);
    await call("PUT", `/api/habits/${read.id}/archive`);

    assert.deepEqual((await call("GET", "/api/charts")).body, {
      by: "week",
      habits: [],
    });
    await call("DELETE", `/api/habits/${read.id}/archive`);
    assert.equal((await call("GET", "/api/charts")).body.habits.length, 1);
  });

  for (const query of ["by=year", "by=", "by=Week", "by=week&by=month"]) {
    test(`refuses ${query}`, async () => {
      const res = await call("GET", `/api/charts?${query}`);

      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: "Charts go by week or by month." });
    });
  }
});
