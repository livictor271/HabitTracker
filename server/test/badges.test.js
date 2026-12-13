import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { createApp } from "../src/app.js";
import { addDays, weekday } from "../src/dates.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import { badgeEarned, badgesOf } from "../src/streaks.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const everyDay = [0, 1, 2, 3, 4, 5, 6];
// Sunday 1 November 2026.
const first = "2026-11-01";
// Some dates in a row, from the 1st unless it says.
const days = (count, start = first) =>
  Array.from({ length: count }, (_, i) => addDays(start, i));

describe("earning badges", () => {
  // A habit with the days it has now and the ones it had before edits.
  const habit = (habitDays, pastDays = []) => ({ days: habitDays, pastDays });
  const badges = (theHabit, checkedOff, date) =>
    badgesOf(theHabit, new Set(checkedOff), date);
  const earned = (theHabit, checkedOff, date) =>
    badgeEarned(theHabit, new Set(checkedOff), date);

  test("a streak of 7 earns a badge, and a streak of 30 another", () => {
    const read = habit(everyDay);
    const upTo = (count) => badges(read, days(count), days(count).at(-1));

    assert.deepEqual(upTo(6), []);
    assert.deepEqual(upTo(7), [7]);
    assert.deepEqual(upTo(29), [7]);
    assert.deepEqual(upTo(30), [7, 30]);
  });

  test("only the days the habit is due count", () => {
    // Mondays, Wednesdays and Fridays, from Monday the 2nd to Monday the 16th.
    const gym = habit([1, 3, 5]);
    const dueDays = days(16).filter((date) => gym.days.includes(weekday(date)));

    assert.equal(dueDays.length, 7);
    assert.deepEqual(badges(gym, dueDays.slice(0, 6), "2026-11-16"), []);
    assert.deepEqual(badges(gym, dueDays, "2026-11-16"), [7]);
  });

  test("a badge stays when the streak ends", () => {
    const read = habit(everyDay);
    // Seven days, then the 8th missed, then two more.
    const checkedOff = [...days(7), ...days(2, "2026-11-09")];

    assert.deepEqual(badges(read, checkedOff, "2026-11-20"), [7]);
  });

  test("two shorter streaks don't add up to a badge", () => {
    const read = habit(everyDay);
    // Four days, then the 5th missed, then four more.
    const checkedOff = [...days(4), ...days(4, "2026-11-06")];

    assert.deepEqual(badges(read, checkedOff, "2026-11-09"), []);
  });

  test("the check-off that reaches 7 is the one that earns the badge", () => {
    const read = habit(everyDay);

    assert.equal(earned(read, days(6), "2026-11-06"), null);
    assert.equal(earned(read, days(7), "2026-11-07"), 7);
    assert.equal(earned(read, days(8), "2026-11-08"), null);
    assert.equal(earned(read, days(30), "2026-11-30"), 30);
  });

  test("reaching 7 again after a break earns nothing", () => {
    const read = habit(everyDay);
    const checkedOff = [...days(7), ...days(7, "2026-11-09")];

    assert.equal(earned(read, checkedOff, "2026-11-15"), null);
  });

  test("earlier days go by the days the habit had then", () => {
    // Every day until the 5th, then only on Saturdays and Sundays. The 1st to
    // the 4th and the weekend after make 6, and Saturday the 14th makes 7.
    const changed = habit([0, 6], [{ days: everyDay, until: "2026-11-05" }]);
    const checkedOff = [...days(4), "2026-11-07", "2026-11-08", "2026-11-14"];

    assert.deepEqual(badges(changed, checkedOff, "2026-11-08"), []);
    assert.deepEqual(badges(changed, checkedOff, "2026-11-14"), [7]);
  });
});

const { skip } = await connectTestDatabase();

describe(
  "badges on the habit list, the calendar and checking off",
  { skip },
  () => {
    let server;
    let call;

    // Moves the clock to noon in New York on a date.
    const goTo = (date) => mock.timers.setTime(Date.parse(`${date}T17:00:00Z`));

    before(async () => {
      mock.timers.enable({ apis: ["Date"] });
      goTo(first);
      server = await listen(createApp({ sessionSecret: "test" }));
      call = visitor(server.url, { "Time-Zone": "America/New_York" });
      const sam = { email: "sam@example.com", password: "correct horse" };
      await call("POST", "/api/signup", sam);
    });

    beforeEach(async () => {
      goTo(first);
      await Promise.all([Habit.deleteMany(), CheckIn.deleteMany()]);
    });

    after(async () => {
      mock.timers.reset();
      server.close();
      await dropTestDatabase();
    });

    async function add(name, habitDays = everyDay) {
      const res = await call("POST", "/api/habits", { name, days: habitDays });
      return res.body.habit;
    }

    // Checks the habit off on a date, after moving the clock to that day, and
    // gives back the habit from the reply.
    async function checkOffOn(date, habit) {
      goTo(date);
      const res = await call("PUT", `/api/habits/${habit.id}/checkins/${date}`);
      return res.body.habit;
    }

    async function checkOffAll(dates, habit) {
      let reply;
      for (const date of dates) reply = await checkOffOn(date, habit);
      return reply;
    }

    const undo = (date, habit) =>
      call("DELETE", `/api/habits/${habit.id}/checkins/${date}`);

    const listed = async () => (await call("GET", "/api/habits")).body.habits;

    test("a new habit has no badges", async () => {
      const read = await add("Read");

      assert.deepEqual(await listed(), [
        { ...read, archived: false, streak: 0, badges: [] },
      ]);
    });

    test("the check-off that reaches 7 says so", async () => {
      const read = await add("Read");
      const replies = [];
      for (const date of days(7)) replies.push(await checkOffOn(date, read));

      assert.deepEqual(
        replies.map((habit) => habit.earned),
        [null, null, null, null, null, null, 7],
      );
      assert.deepEqual(replies.at(-1), {
        ...read,
        done: true,
        streak: 7,
        earned: 7,
      });
    });

    test("the habit list and the calendar show the badges", async () => {
      const read = await add("Read");
      await add("Nap");
      await checkOffAll(days(7), read);
      const calendar = await call("GET", `/api/habits/${read.id}/calendar`);

      assert.deepEqual(
        (await listed()).map((habit) => habit.badges),
        [[7], []],
      );
      assert.deepEqual(calendar.body.habit.badges, [7]);
    });

    test("a streak of 30 earns the second badge", async () => {
      const read = await add("Read");

      assert.equal((await checkOffAll(days(30), read)).earned, 30);
      assert.deepEqual((await listed())[0].badges, [7, 30]);
    });

    test("days the habit isn't due don't count", async () => {
      // Weekdays only. Monday the 2nd to Tuesday the 10th is seven of them, with
      // a weekend in between.
      const work = await add("Work", [1, 2, 3, 4, 5]);
      const weekdays = days(9, "2026-11-02").filter((date) =>
        work.days.includes(weekday(date)),
      );
      const reply = await checkOffAll(weekdays, work);

      assert.equal(weekdays.length, 7);
      assert.equal(reply.streak, 7);
      assert.equal(reply.earned, 7);
    });

    test("a badge stays after the streak ends", async () => {
      const read = await add("Read");
      await checkOffAll(days(7), read);
      // The 8th goes by without a check-off.
      goTo("2026-11-09");
      const [habit] = await listed();
      const archived = await call("PUT", `/api/habits/${read.id}/archive`);

      assert.equal(habit.streak, 0);
      assert.deepEqual(habit.badges, [7]);
      assert.deepEqual(archived.body.habit.badges, [7]);
    });

    test("reaching 7 again doesn't earn the badge again", async () => {
      const read = await add("Read");
      await checkOffAll(days(7), read);
      const reply = await checkOffAll(days(7, "2026-11-09"), read);

      assert.equal(reply.streak, 7);
      assert.equal(reply.earned, null);
      assert.deepEqual((await listed())[0].badges, [7]);
    });

    test("undoing the check-off that earned a badge takes it back", async () => {
      const read = await add("Read");
      await checkOffAll(days(7), read);
      const undone = await undo("2026-11-07", read);

      assert.deepEqual(undone.body, {
        habit: { ...read, done: false, streak: 6 },
      });
      assert.deepEqual((await listed())[0].badges, []);
      assert.equal((await checkOffOn("2026-11-07", read)).earned, 7);
    });

    test("undoing a later check-off keeps the badge", async () => {
      const read = await add("Read");
      await checkOffAll(days(8), read);
      await undo("2026-11-08", read);

      assert.deepEqual((await listed())[0].badges, [7]);
    });

    test("a second tap doesn't earn the badge twice", async () => {
      const read = await add("Read");
      await checkOffAll(days(7), read);
      const again = await checkOffOn("2026-11-07", read);

      assert.equal(again.streak, 7);
      assert.equal(again.earned, null);
    });

    test("changing the days doesn't take a badge away", async () => {
      const read = await add("Read");
      await checkOffAll(days(7), read);
      goTo("2026-11-08");
      await call("PUT", `/api/habits/${read.id}`, { name: "Read", days: [3] });

      assert.deepEqual((await listed())[0].badges, [7]);
    });

    test("check-offs from before badges existed count", async () => {
      const read = await add("Read");
      const checkIns = days(7).map((date) => ({ habitId: read.id, date }));
      await CheckIn.insertMany(checkIns);
      goTo("2026-11-07");

      assert.deepEqual((await listed())[0].badges, [7]);
    });
  },
);
