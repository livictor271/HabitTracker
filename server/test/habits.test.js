import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import Habit from "../src/models/Habit.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("POST /api/habits", { skip }, () => {
  const gym = { name: "Gym", days: [1, 3] };
  let server;
  let call;
  let user;

  before(async () => {
    server = await listen(createApp({ sessionSecret: "test" }));
    call = visitor(server.url);
    const sam = { email: "sam@example.com", password: "correct horse" };
    ({ user } = (await call("POST", "/api/signup", sam)).body);
  });

  beforeEach(async () => {
    await Habit.deleteMany();
  });

  after(async () => {
    server.close();
    await dropTestDatabase();
  });

  const add = (body) => call("POST", "/api/habits", body);

  async function refuses(body, field) {
    const res = await add(body);

    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Some fields need fixing.");
    assert.deepEqual(Object.keys(res.body.fields), [field]);
    assert.equal(await Habit.countDocuments(), 0);
  }

  test("saves the habit and sends it back", async () => {
    const res = await add(gym);
    const habit = await Habit.findOne();

    assert.equal(res.status, 201);
    assert.deepEqual(res.body, {
      habit: {
        id: habit.id,
        name: "Gym",
        days: [1, 3],
        category: null,
        reminder: null,
      },
    });
  });

  test("makes it the logged in user's", async () => {
    await add(gym);

    assert.equal((await Habit.findOne()).userId.toString(), user.id);
  });

  test("refuses a stranger", async () => {
    const res = await visitor(server.url)("POST", "/api/habits", gym);

    assert.equal(res.status, 401);
    assert.equal(await Habit.countDocuments(), 0);
  });

  test("doesn't let the body choose an owner or an id", async () => {
    const other = "0".repeat(24);
    await add({ ...gym, userId: other, _id: other, id: other });
    const habit = await Habit.findOne();

    assert.equal(habit.userId.toString(), user.id);
    assert.notEqual(habit.id, other);
  });

  test("trims the name", async () => {
    const res = await add({ ...gym, name: "  Gym " });

    assert.equal(res.body.habit.name, "Gym");
  });

  test("takes a name of 60 characters and not 61", async () => {
    const res = await add({ ...gym, name: ` ${"x".repeat(60)} ` });

    assert.equal(res.status, 201);
    await Habit.deleteMany();
    await refuses({ ...gym, name: "x".repeat(61) }, "name");
  });

  for (const name of [undefined, null, 42, "", "   ", ["Gym"], { $gt: "" }]) {
    test(`refuses ${JSON.stringify(name)} as a name`, () =>
      refuses({ ...gym, name }, "name"));
  }

  test("sends days back lowest first, without repeats", async () => {
    const res = await add({ ...gym, days: [6, 3, 0, 3] });

    assert.deepEqual(res.body.habit.days, [0, 3, 6]);
  });

  test("takes all seven days", async () => {
    const days = [0, 1, 2, 3, 4, 5, 6];

    assert.deepEqual((await add({ ...gym, days })).body.habit.days, days);
  });

  const notDays = [
    ...[undefined, null, [], 1, "1", { 0: 1 }],
    ...[[7], [-1], [1.5], ["1"], ["mon"], [null], [true], [[1]], [1, 7]],
  ];
  for (const days of notDays) {
    test(`refuses ${JSON.stringify(days)} as days`, () =>
      refuses({ ...gym, days }, "days"));
  }

  test("says what days look like when it gets day names", async () => {
    const res = await add({ ...gym, days: ["mon", "wed"] });

    assert.equal(
      res.body.fields.days,
      "Days are numbers from 0 (Sunday) to 6 (Saturday).",
    );
  });

  test("reports both fields when nothing is sent", async () => {
    const { cookie } = await call("GET", "/api/me");
    const res = await fetch(`${server.url}/api/habits`, {
      method: "POST",
      headers: { Cookie: cookie },
    });

    assert.equal(res.status, 400);
    assert.deepEqual((await res.json()).fields, {
      name: "Give the habit a name.",
      days: "Pick at least one day.",
    });
  });
});
