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

describe("categories", { skip }, () => {
  let server;
  let call;
  let other;

  before(async () => {
    server = await listen(createApp({ sessionSecret: "test" }));
    const password = "correct horse";
    call = visitor(server.url);
    await call("POST", "/api/signup", { email: "sam@example.com", password });
    other = visitor(server.url);
    await other("POST", "/api/signup", { email: "al@example.com", password });
  });

  beforeEach(async () => {
    await Habit.deleteMany();
  });

  after(async () => {
    server.close();
    await dropTestDatabase();
  });

  const send = (body, who = call) => who("POST", "/api/habits", body);

  // A Monday habit in the category given.
  async function add(name, category, who = call) {
    return (await send({ name, days: [1], category }, who)).body.habit;
  }

  const edit = (habit, category) =>
    call("PUT", `/api/habits/${habit.id}`, {
      name: habit.name,
      days: habit.days,
      category,
    });

  const categories = async (who = call) =>
    (await who("GET", "/api/categories")).body.categories;

  test("adding a habit saves its category and sends it back", async () => {
    const res = await send({ name: "Gym", days: [1, 3], category: "Fitness" });
    const habit = await Habit.findOne();

    assert.equal(res.status, 201);
    assert.deepEqual(res.body, {
      habit: {
        id: habit.id,
        name: "Gym",
        days: [1, 3],
        category: "Fitness",
        reminder: null,
      },
    });
  });

  test("trims the category", async () => {
    assert.equal((await add("Gym", "  Fitness ")).category, "Fitness");
  });

  for (const category of [undefined, null, "", "   "]) {
    test(`${JSON.stringify(category)} means no category`, async () => {
      assert.equal((await add("Gym", category)).category, null);
    });
  }

  test("takes a category of 30 characters and not 31", async () => {
    const thirty = "x".repeat(30);
    assert.equal((await add("Gym", ` ${thirty} `)).category, thirty);

    const res = await send({ name: "Run", days: [1], category: `${thirty}x` });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Some fields need fixing.");
    assert.deepEqual(res.body.fields, {
      category: "Use at most 30 characters.",
    });
    assert.equal(await Habit.countDocuments(), 1);
  });

  for (const category of [42, true, ["Health"], { $gt: "" }]) {
    test(`refuses ${JSON.stringify(category)} as a category`, async () => {
      const res = await send({ name: "Gym", days: [1], category });

      assert.equal(res.status, 400);
      assert.deepEqual(res.body.fields, { category: "A category is text." });
      assert.equal(await Habit.countDocuments(), 0);
    });
  }

  test("capitals don't make a new category", async () => {
    await add("Gym", "Fitness");
    const run = await add("Run", "fitness");
    const swim = await add("Swim", "FITNESS");

    assert.equal(run.category, "Fitness");
    assert.equal(swim.category, "Fitness");
    assert.deepEqual(await categories(), ["Fitness"]);
  });

  test("another account's spelling doesn't count", async () => {
    await add("Run", "fitness", other);

    assert.equal((await add("Gym", "Fitness")).category, "Fitness");
  });

  test("editing changes the category", async () => {
    const gym = await add("Gym", "Fitness");
    const res = await edit(gym, "Health");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { habit: { ...gym, category: "Health" } });
  });

  test("editing can take a habit out of its category", async () => {
    const gym = await add("Gym", "Fitness");

    assert.equal((await edit(gym, "")).body.habit.category, null);
  });

  test("an edit that leaves out the category takes it away", async () => {
    const gym = await add("Gym", "Fitness");
    const res = await call("PUT", `/api/habits/${gym.id}`, {
      name: "Gym",
      days: [1],
    });

    assert.equal(res.body.habit.category, null);
  });

  test("editing refuses a category of 31 characters", async () => {
    const gym = await add("Gym", "Fitness");
    const res = await edit(gym, "x".repeat(31));

    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.fields), ["category"]);
    assert.equal((await Habit.findById(gym.id)).category, "Fitness");
  });

  test("an edit takes the spelling another habit has", async () => {
    await add("Gym", "Fitness");
    const walk = await add("Walk", "Health");

    assert.equal((await edit(walk, "fitness")).body.habit.category, "Fitness");
  });

  test("editing the only habit in a category can change its capitals", async () => {
    const gym = await add("Gym", "fitness");

    assert.equal((await edit(gym, "Fitness")).body.habit.category, "Fitness");
    assert.deepEqual(await categories(), ["Fitness"]);
  });

  test("lists each category once, A to Z whatever the capitals", async () => {
    await add("Walk", "Health");
    await add("Gym", "Fitness");
    await add("Draw", "art");
    await add("Run", "Fitness");
    await add("Nap");
    const res = await call("GET", "/api/categories");

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { categories: ["art", "Fitness", "Health"] });
  });

  test("without habits there are no categories", async () => {
    assert.deepEqual(await categories(), []);
  });

  test("only lists your own categories", async () => {
    await add("Gym", "Fitness");
    await add("Run", "Running", other);

    assert.deepEqual(await categories(), ["Fitness"]);
    assert.deepEqual(await categories(other), ["Running"]);
  });

  test("an archived habit's category stays on the list", async () => {
    const gym = await add("Gym", "Fitness");
    await call("PUT", `/api/habits/${gym.id}/archive`);

    assert.deepEqual(await categories(), ["Fitness"]);
    assert.equal((await add("Run", "fitness")).category, "Fitness");
  });

  test("a category is gone once no habit has it", async () => {
    const gym = await add("Gym", "Fitness");
    const run = await add("Run", "Fitness");
    await edit(gym, "Health");
    assert.deepEqual(await categories(), ["Fitness", "Health"]);

    await edit(run, null);
    assert.deepEqual(await categories(), ["Health"]);
  });

  test("the habit list has each habit's category", async () => {
    await add("Gym", "Fitness");
    await add("Nap");
    const { habits } = (await call("GET", "/api/habits")).body;

    assert.deepEqual(
      habits.map((habit) => habit.category),
      ["Fitness", null],
    );
  });

  test("a habit saved before categories existed has none", async () => {
    const gym = await add("Gym", "Fitness");
    await Habit.updateOne({ _id: gym.id }, { $unset: { category: 1 } });

    assert.equal((await Habit.collection.findOne()).category, undefined);
    assert.deepEqual((await call("GET", "/api/habits")).body.habits, [
      { ...gym, category: null, archived: false, streak: 0, badges: [] },
    ]);
    assert.deepEqual(await categories(), []);
  });
});
