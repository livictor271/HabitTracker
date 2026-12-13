import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { createApp } from "../src/app.js";
import { datesIn } from "../src/dates.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import User from "../src/models/User.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("sharing habits with a link", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Wednesday 2 December 2026 is "today".
  const monday = "2026-11-30";
  const tuesday = "2026-12-01";
  const wednesday = "2026-12-02";
  const newYork = { "Time-Zone": "America/New_York" };
  const brokenLink = {
    error: "This link doesn't work. Sharing may have been turned off.",
  };
  let server;
  let sam;
  let al;
  // Never logs in.
  let stranger;

  // Moves the clock to noon in New York on a date.
  const goTo = (date) => mock.timers.setTime(Date.parse(`${date}T17:00:00Z`));

  before(async () => {
    mock.timers.enable({ apis: ["Date"] });
    goTo(wednesday);
    server = await listen(createApp({ sessionSecret: "test" }));
    const password = "correct horse";
    sam = visitor(server.url, newYork);
    await sam("POST", "/api/signup", { email: "sam@example.com", password });
    al = visitor(server.url, newYork);
    await al("POST", "/api/signup", { email: "al@example.com", password });
    stranger = visitor(server.url, newYork);
  });

  beforeEach(async () => {
    goTo(wednesday);
    await Promise.all([
      Habit.deleteMany(),
      CheckIn.deleteMany(),
      User.updateMany({}, { $unset: { shareToken: 1 } }),
    ]);
  });

  after(async () => {
    mock.timers.reset();
    server.close();
    await dropTestDatabase();
  });

  async function add(call, name, days) {
    return (await call("POST", "/api/habits", { name, days })).body.habit;
  }

  async function checkOffOn(date, habit) {
    goTo(date);
    await sam("PUT", `/api/habits/${habit.id}/checkins/${date}`);
  }

  // Turns sharing on for whoever call is, and returns the token.
  async function share(call) {
    return (await call("PUT", "/api/share")).body.token;
  }

  // Every day of a month with no status, except the ones given.
  function month(name, statuses = {}) {
    return datesIn(name).map((date) => ({
      date,
      status: statuses[date] ?? null,
    }));
  }

  test("is off until it's turned on", async () => {
    const res = await sam("GET", "/api/share");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { token: null });
  });

  test("needs a log in to turn on, off or look at", async () => {
    for (const method of ["GET", "PUT", "DELETE"]) {
      const res = await stranger(method, "/api/share");
      assert.equal(res.status, 401, method);
    }
  });

  test("turning it on makes a link nobody can guess", async () => {
    const res = await sam("PUT", "/api/share");
    const { token } = res.body;

    assert.equal(res.status, 200);
    assert.match(token, /^[\w-]{32}$/);
    assert.deepEqual((await sam("GET", "/api/share")).body, { token });
    // Random, so another account's is different.
    assert.notEqual(await share(al), token);
  });

  test("turning it on again keeps the same link", async () => {
    const token = await share(sam);
    const res = await sam("PUT", "/api/share");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { token });
  });

  test("anyone with the link sees the habits without logging in", async () => {
    goTo(monday);
    const gym = await add(sam, "Gym", [1, 3]);
    await checkOffOn(monday, gym);
    goTo(tuesday);
    const read = await add(sam, "Read", everyDay);
    await checkOffOn(tuesday, read);
    await checkOffOn(wednesday, read);
    const token = await share(sam);

    const res = await stranger("GET", `/api/shared/${token}`);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      month: "2026-12",
      today: wednesday,
      habits: [
        {
          name: "Gym",
          days: [1, 3],
          streak: 1,
          calendar: month("2026-12", { [tuesday]: "rest", [wednesday]: "due" }),
        },
        {
          name: "Read",
          days: everyDay,
          streak: 2,
          calendar: month("2026-12", {
            [tuesday]: "done",
            [wednesday]: "done",
          }),
        },
      ],
    });
    // Nothing about the account, and no session for the visitor.
    assert.doesNotMatch(JSON.stringify(res.body), /sam@example\.com/);
    assert.equal(res.setCookie, null);
  });

  test("shows what the habit's own calendar and streak show", async () => {
    goTo(monday);
    const gym = await add(sam, "Gym", everyDay);
    await checkOffOn(monday, gym);
    await checkOffOn(wednesday, gym);
    const token = await share(sam);

    const [shared] = (await stranger("GET", `/api/shared/${token}`)).body
      .habits;
    const own = (await sam("GET", `/api/habits/${gym.id}/calendar`)).body;

    assert.deepEqual(shared.calendar, own.days);
    assert.equal(shared.streak, own.habit.streak);
    assert.equal(own.days.find((day) => day.date === tuesday).status, "missed");
  });

  test("leaves out archived habits until they're restored", async () => {
    await add(sam, "Gym", everyDay);
    const read = await add(sam, "Read", everyDay);
    const token = await share(sam);
    const names = async () =>
      (await stranger("GET", `/api/shared/${token}`)).body.habits.map(
        (habit) => habit.name,
      );

    await sam("PUT", `/api/habits/${read.id}/archive`);
    assert.deepEqual(await names(), ["Gym"]);

    await sam("DELETE", `/api/habits/${read.id}/archive`);
    assert.deepEqual(await names(), ["Gym", "Read"]);
  });

  test("shows only the habits of the account that shared", async () => {
    await add(sam, "Gym", everyDay);
    await add(al, "Swim", everyDay);
    const names = async (token) =>
      (await stranger("GET", `/api/shared/${token}`)).body.habits.map(
        (habit) => habit.name,
      );

    assert.deepEqual(await names(await share(sam)), ["Gym"]);
    assert.deepEqual(await names(await share(al)), ["Swim"]);
  });

  test("shows the same to a friend who is logged in", async () => {
    await add(sam, "Gym", everyDay);
    const token = await share(sam);

    const asFriend = await al("GET", `/api/shared/${token}`);
    const asStranger = await stranger("GET", `/api/shared/${token}`);

    assert.equal(asFriend.status, 200);
    assert.deepEqual(asFriend.body, asStranger.body);
  });

  test("turning it off kills the link, and on again makes a new one", async () => {
    await add(sam, "Gym", everyDay);
    const first = await share(sam);

    const off = await sam("DELETE", "/api/share");
    assert.equal(off.status, 200);
    assert.deepEqual(off.body, { token: null });
    assert.deepEqual((await sam("GET", "/api/share")).body, { token: null });
    const dead = await stranger("GET", `/api/shared/${first}`);
    assert.equal(dead.status, 404);
    assert.deepEqual(dead.body, brokenLink);

    const second = await share(sam);
    assert.notEqual(second, first);
    assert.equal((await stranger("GET", `/api/shared/${first}`)).status, 404);
    assert.equal((await stranger("GET", `/api/shared/${second}`)).status, 200);
  });

  test("turning it off twice is fine", async () => {
    await share(sam);
    await sam("DELETE", "/api/share");
    const res = await sam("DELETE", "/api/share");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { token: null });
  });

  test("any number of accounts can have it off", async () => {
    await share(sam);
    await share(al);

    assert.equal((await sam("DELETE", "/api/share")).status, 200);
    assert.equal((await al("DELETE", "/api/share")).status, 200);
    assert.notEqual(await share(sam), null);
  });

  test("a made-up link gets a 404", async () => {
    await share(sam);
    for (const token of ["abc", "A".repeat(32), "%20"]) {
      const res = await stranger("GET", `/api/shared/${token}`);
      assert.equal(res.status, 404, token);
      assert.deepEqual(res.body, brokenLink);
    }
  });

  test("the link can't change anything", async () => {
    await add(sam, "Gym", everyDay);
    const token = await share(sam);

    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await stranger(method, `/api/shared/${token}`);
      assert.equal(res.status, 404, method);
    }
    assert.equal(
      (await stranger("GET", `/api/shared/${token}`)).body.habits.length,
      1,
    );
  });

  test("today and this month are where the friend is", async () => {
    // Noon on Monday 30 November in New York is already Tuesday 1 December
    // in Kiritimati.
    goTo(monday);
    await add(sam, "Gym", everyDay);
    const token = await share(sam);
    const kiritimati = visitor(server.url, {
      "Time-Zone": "Pacific/Kiritimati",
    });

    const there = (await kiritimati("GET", `/api/shared/${token}`)).body;
    const here = (await stranger("GET", `/api/shared/${token}`)).body;

    assert.equal(there.month, "2026-12");
    assert.equal(there.today, tuesday);
    assert.equal(here.month, "2026-11");
    assert.equal(here.today, monday);
  });

  test("the token isn't in the account's own replies", async () => {
    await share(sam);
    const res = await sam("GET", "/api/me");

    assert.deepEqual(Object.keys(res.body.user).sort(), ["email", "id"]);
  });
});
