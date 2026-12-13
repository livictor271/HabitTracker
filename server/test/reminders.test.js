import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createApp } from "../src/app.js";
import CheckIn from "../src/models/CheckIn.js";
import Habit from "../src/models/Habit.js";
import { sendReminders, startReminders } from "../src/reminders.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("reminders", { skip }, () => {
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  // Sunday 29 November 2026 and the days after it.
  const sunday = "2026-11-29";
  const monday = "2026-11-30";
  const tuesday = "2026-12-01";
  const wednesday = "2026-12-02";
  const password = "correct horse";
  const notATime = {
    error: "Some fields need fixing.",
    fields: { reminder: "A reminder time looks like 07:30." },
  };
  let server;
  // Sam is in New York and Lee in Los Angeles.
  let sam;
  let lee;

  // Moves the clock to a time of day in New York, which is 5 hours behind UTC
  // in winter.
  const goTo = (date, time) =>
    mock.timers.setTime(Date.parse(`${date}T${time}:00-05:00`));

  before(async () => {
    // The links in the emails go to the dev server unless one is set.
    delete process.env.APP_URL;
    delete process.env.RENDER_EXTERNAL_URL;
    mock.timers.enable({ apis: ["Date"] });
    goTo(sunday, "12:00");
    server = await listen(createApp({ sessionSecret: "test" }));
    sam = visitor(server.url, { "Time-Zone": "America/New_York" });
    await sam("POST", "/api/signup", { email: "sam@example.com", password });
    lee = visitor(server.url, { "Time-Zone": "America/Los_Angeles" });
    await lee("POST", "/api/signup", { email: "lee@example.com", password });
  });

  // Every habit is added at noon on Sunday unless a test moves the clock first.
  beforeEach(async () => {
    goTo(sunday, "12:00");
    await Promise.all([Habit.deleteMany(), CheckIn.deleteMany()]);
  });

  after(async () => {
    mock.timers.reset();
    server.close();
    await dropTestDatabase();
  });

  // A habit called Gym, due every day, unless the fields say otherwise.
  async function add(fields, who = sam) {
    const habit = { name: "Gym", days: everyDay, ...fields };
    return (await who("POST", "/api/habits", habit)).body.habit;
  }

  // Sends back every field, like the edit page, with the changes.
  const edit = (habit, changes, who = sam) =>
    who("PUT", `/api/habits/${habit.id}`, { ...habit, ...changes });

  // Sam logged in on another device, one that sends these headers.
  async function samOn(headers) {
    const device = visitor(server.url, headers);
    await device("POST", "/api/login", { email: "sam@example.com", password });
    return device;
  }

  // Looks for reminders to send, like the server does every minute, and gives
  // back the emails that went out.
  async function look() {
    const emails = [];
    await sendReminders(async (email) => {
      emails.push(email);
    });
    return emails;
  }

  // Who each email went to and what it was about.
  const sent = (emails) => emails.map(({ to, subject }) => `${to}: ${subject}`);

  // Waits up to 2 seconds for something the timer does.
  async function until(done) {
    for (let waited = 0; !done(); waited += 10) {
      if (waited >= 2000) assert.fail("Gave up after 2 seconds");
      await wait(10);
    }
  }

  describe("setting one", () => {
    test("a habit has no reminder unless it's given one", async () => {
      assert.equal((await add()).reminder, null);
    });

    test("adding a habit with a reminder saves it and sends it back", async () => {
      const res = await sam("POST", "/api/habits", {
        name: "Gym",
        days: [1, 3],
        reminder: "07:30",
      });
      const habit = await Habit.findOne();

      assert.equal(res.status, 201);
      assert.deepEqual(res.body, {
        habit: {
          id: habit.id,
          name: "Gym",
          days: [1, 3],
          category: null,
          reminder: "07:30",
        },
      });
    });

    test("the habit list and the Today list have it too", async () => {
      await add({ reminder: "07:30" });
      const list = (await sam("GET", "/api/habits")).body;
      const today = (await sam("GET", "/api/today")).body;

      assert.equal(list.habits[0].reminder, "07:30");
      assert.equal(today.habits[0].reminder, "07:30");
    });

    test("editing sets, changes and clears it", async () => {
      const gym = await add();
      const set = await edit(gym, { reminder: "07:30" });
      const changed = await edit(gym, { reminder: "21:05" });
      const cleared = await edit(gym, { reminder: null });

      assert.equal(set.status, 200);
      assert.equal(set.body.habit.reminder, "07:30");
      assert.equal(changed.body.habit.reminder, "21:05");
      assert.equal(cleared.body.habit.reminder, null);
    });

    test("an edit that leaves it out clears it, like any field", async () => {
      const gym = await add({ reminder: "07:30" });
      const res = await sam("PUT", `/api/habits/${gym.id}`, {
        name: "Gym",
        days: everyDay,
      });

      assert.equal(res.body.habit.reminder, null);
    });

    for (const reminder of [null, ""]) {
      test(`${JSON.stringify(reminder)} means no reminder`, async () => {
        const gym = await add({ reminder: "07:30" });

        assert.equal((await add({ reminder })).reminder, null);
        assert.equal((await edit(gym, { reminder })).body.habit.reminder, null);
      });
    }

    test("takes any time from 00:00 to 23:59", async () => {
      for (const reminder of ["00:00", "09:05", "12:00", "23:59"]) {
        assert.equal((await add({ reminder })).reminder, reminder);
      }
    });

    const notTimes = [
      ...["7:30", "24:00", "12:60", "07:30:00", "07.30", "noon", " 07:30"],
      ...[730, true, ["07:30"], { hour: 7 }],
    ];
    for (const reminder of notTimes) {
      test(`turns down ${JSON.stringify(reminder)} as a reminder`, async () => {
        const gym = await add();
        const added = await sam("POST", "/api/habits", {
          name: "Run",
          days: everyDay,
          reminder,
        });
        const edited = await edit(gym, { reminder });

        assert.equal(added.status, 400);
        assert.deepEqual(added.body, notATime);
        assert.equal(edited.status, 400);
        assert.deepEqual(edited.body, notATime);
        const { habits } = (await sam("GET", "/api/habits")).body;
        assert.deepEqual(
          habits.map(({ name, reminder }) => [name, reminder]),
          [["Gym", null]],
        );
      });
    }
  });

  describe("the emails", () => {
    test("one goes to the owner at the time, on a day the habit is due", async () => {
      const gym = await add({ reminder: "07:30" });
      const todayPage = "http://localhost:5173/";
      const editPage = `http://localhost:5173/habits/${gym.id}/edit`;

      goTo(monday, "07:29");
      assert.deepEqual(await look(), []);
      goTo(monday, "07:30");
      assert.deepEqual(await look(), [
        {
          to: "sam@example.com",
          subject: "Reminder: Gym",
          text: [
            "Gym is due today and isn't checked off yet.",
            `Check it off on your Today page: ${todayPage}`,
            `To stop these emails, clear the reminder on the habit's edit page: ${editPage}`,
          ].join("\n\n"),
          html: [
            "<p>Gym is due today and isn't checked off yet.</p>",
            `<p><a href="${todayPage}">Check it off on your Today page</a></p>`,
            `<p>To stop these emails, clear the reminder on <a href="${editPage}">the habit's edit page</a>.</p>`,
          ].join("\n"),
        },
      ]);
    });

    test("the links go where APP_URL says, when it's set", async (t) => {
      process.env.APP_URL = "https://habits.example.com/";
      t.after(() => delete process.env.APP_URL);
      const gym = await add({ reminder: "07:30" });
      goTo(monday, "07:30");
      const [email] = await look();

      assert.match(
        email.text,
        /Today page: https:\/\/habits\.example\.com\/\n/,
      );
      assert.ok(
        email.text.endsWith(`https://habits.example.com/habits/${gym.id}/edit`),
      );
    });

    test("a habit's name can't add HTML to the email", async () => {
      await add({ name: `<b>Gym</b> & "Run"`, reminder: "07:30" });
      goTo(monday, "07:30");
      const [email] = await look();

      assert.equal(email.subject, `Reminder: <b>Gym</b> & "Run"`);
      assert.ok(email.text.startsWith(`<b>Gym</b> & "Run" is due today`));
      assert.ok(
        email.html.startsWith(
          "<p>&#60;b&#62;Gym&#60;/b&#62; &#38; &#34;Run&#34; is due today",
        ),
      );
    });

    test("each email goes to the habit's owner", async () => {
      await add({ name: "Gym", reminder: "07:30" });
      // 04:30 in Los Angeles is 07:30 in New York.
      await add({ name: "Run", reminder: "04:30" }, lee);
      goTo(monday, "07:30");

      assert.deepEqual(sent(await look()).sort(), [
        "lee@example.com: Reminder: Run",
        "sam@example.com: Reminder: Gym",
      ]);
    });

    test("none when the habit is checked off", async () => {
      const gym = await add({ reminder: "07:30" });
      goTo(monday, "07:00");
      await sam("PUT", `/api/habits/${gym.id}/checkins/${monday}`);

      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
    });

    test("none on a day the habit isn't due", async () => {
      // Mondays and Wednesdays.
      await add({ days: [1, 3], reminder: "07:30" });

      goTo(tuesday, "07:30");
      assert.deepEqual(await look(), []);
      goTo(wednesday, "07:30");
      assert.deepEqual(sent(await look()), ["sam@example.com: Reminder: Gym"]);
    });

    test("none while the habit is archived", async () => {
      const gym = await add({ reminder: "07:30" });
      await sam("PUT", `/api/habits/${gym.id}/archive`);

      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
      await sam("DELETE", `/api/habits/${gym.id}/archive`);
      assert.deepEqual(sent(await look()), ["sam@example.com: Reminder: Gym"]);
    });

    test("at most one a day for each habit", async () => {
      await add({ reminder: "07:30" });

      goTo(monday, "07:30");
      assert.equal((await look()).length, 1);
      goTo(monday, "07:31");
      assert.equal((await look()).length, 0);
      goTo(monday, "23:59");
      assert.equal((await look()).length, 0);
      goTo(tuesday, "07:30");
      assert.equal((await look()).length, 1);
    });

    test("none once the reminder is cleared", async () => {
      const gym = await add({ reminder: "07:30" });
      await edit(gym, { reminder: null });

      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
    });

    test("one the server missed goes out later that day, not the next", async () => {
      await add({ reminder: "07:30" });

      // Monday's time went by with nobody looking.
      goTo(tuesday, "06:00");
      assert.deepEqual(await look(), []);
      goTo(tuesday, "11:00");
      assert.deepEqual(sent(await look()), ["sam@example.com: Reminder: Gym"]);
    });
  });

  describe("time zones", () => {
    test("the time is the one where the reminder was set", async () => {
      await add({ reminder: "07:30" }, lee);

      // 04:30 in Los Angeles.
      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
      goTo(monday, "10:30");
      assert.deepEqual(sent(await look()), ["lee@example.com: Reminder: Gym"]);
    });

    test("so is the day", async () => {
      // Mondays only.
      await add({ days: [1], reminder: "23:00" }, lee);
      // 11 PM on Monday in Los Angeles, when it's Tuesday in New York.
      goTo(tuesday, "02:00");

      assert.deepEqual(sent(await look()), ["lee@example.com: Reminder: Gym"]);
    });

    test("a device that doesn't send its time zone sets it in UTC", async () => {
      await add({ reminder: "07:30" }, await samOn({}));

      // 07:29 and 07:30 in UTC.
      goTo(monday, "02:29");
      assert.deepEqual(await look(), []);
      goTo(monday, "02:30");
      assert.deepEqual(sent(await look()), ["sam@example.com: Reminder: Gym"]);
    });

    test("saving it from another time zone moves it there", async () => {
      const gym = await add({ reminder: "07:30" });
      await edit(gym, {}, await samOn({ "Time-Zone": "America/Chicago" }));

      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
      // 07:30 in Chicago.
      goTo(monday, "08:30");
      assert.deepEqual(sent(await look()), ["sam@example.com: Reminder: Gym"]);
    });
  });

  describe("changing it", () => {
    test("one set after its time starts the next day", async () => {
      goTo(monday, "08:00");
      await add({ reminder: "07:30" });

      assert.deepEqual(await look(), []);
      goTo(tuesday, "07:30");
      assert.equal((await look()).length, 1);
    });

    test("moving it later in the day still sends it that day", async () => {
      goTo(monday, "07:00");
      const gym = await add({ reminder: "07:30" });
      goTo(monday, "07:10");
      await edit(gym, { reminder: "09:00" });

      goTo(monday, "07:30");
      assert.deepEqual(await look(), []);
      goTo(monday, "09:00");
      assert.equal((await look()).length, 1);
    });

    test("moving it to a time that has gone by starts it the next day", async () => {
      goTo(monday, "07:00");
      const gym = await add({ reminder: "09:00" });
      goTo(monday, "08:00");
      await edit(gym, { reminder: "07:45" });

      assert.deepEqual(await look(), []);
      goTo(tuesday, "07:45");
      assert.equal((await look()).length, 1);
    });

    test("one that went out doesn't go out again that day at a new time", async () => {
      const gym = await add({ reminder: "07:30" });
      goTo(monday, "07:30");
      await look();
      await edit(gym, { reminder: "09:00" });

      goTo(monday, "09:00");
      assert.deepEqual(await look(), []);
      // Nor after clearing it and setting it again.
      await edit(gym, { reminder: null });
      await edit(gym, { reminder: "10:00" });
      goTo(monday, "10:00");
      assert.deepEqual(await look(), []);
      goTo(tuesday, "10:00");
      assert.equal((await look()).length, 1);
    });

    test("renaming the habit doesn't move the reminder to the next day", async () => {
      goTo(monday, "07:00");
      const gym = await add({ reminder: "07:30" });
      // After 07:30, before anyone looked: the server was asleep then.
      goTo(monday, "08:00");
      await edit(gym, { name: "Gym class" });

      assert.deepEqual(sent(await look()), [
        "sam@example.com: Reminder: Gym class",
      ]);
    });
  });

  describe("sending them", () => {
    test("two looks at the same time send one email", async () => {
      await add({ reminder: "07:30" });
      goTo(monday, "07:30");
      const emails = [];
      const send = async (email) => {
        emails.push(email);
      };
      await Promise.all([sendReminders(send), sendReminders(send)]);

      assert.equal(emails.length, 1);
    });

    test("an email that fails to send is tried again at the next look", async (t) => {
      const gym = await add({ reminder: "07:30" });
      const logged = t.mock.method(console, "error", () => {});
      goTo(monday, "07:30");
      await sendReminders(async () => {
        throw new Error("Brevo answered 500");
      });

      goTo(monday, "07:31");
      assert.equal((await look()).length, 1);
      assert.deepEqual(
        logged.mock.calls.map((call) => call.arguments),
        [
          [
            `Could not send the reminder for habit ${gym.id}: Brevo answered 500`,
          ],
        ],
      );
    });

    test("the server looks as soon as it starts", async () => {
      await add({ reminder: "07:30" });
      goTo(monday, "07:30");
      const emails = [];
      // The minute between looks is longer than until() waits.
      const timer = startReminders(async (email) => {
        emails.push(email);
      });

      try {
        await until(() => emails.length === 1);
      } finally {
        clearInterval(timer);
      }
    });

    test("and then again and again", async () => {
      await add({ reminder: "07:30" });
      goTo(monday, "07:00");
      const emails = [];
      // Every 10 milliseconds instead of every minute.
      const timer = startReminders(async (email) => {
        emails.push(email);
      }, 10);

      try {
        goTo(monday, "07:30");
        await until(() => emails.length === 1);
        goTo(tuesday, "07:30");
        await until(() => emails.length === 2);
      } finally {
        clearInterval(timer);
      }
    });

    test("a look that fails doesn't stop the ones after it", async (t) => {
      await add({ reminder: "07:30" });
      goTo(monday, "07:30");
      const logged = t.mock.method(console, "error", () => {});
      const find = t.mock.method(Habit, "find");
      find.mock.mockImplementationOnce(() => {
        throw new Error("connection lost");
      });
      const emails = [];
      const timer = startReminders(async (email) => {
        emails.push(email);
      }, 10);

      try {
        await until(() => emails.length === 1);
      } finally {
        clearInterval(timer);
      }
      assert.deepEqual(
        logged.mock.calls.map((call) => call.arguments),
        [["Could not look for reminders to send: connection lost"]],
      );
    });
  });
});
