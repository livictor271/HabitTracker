import assert from "node:assert/strict";
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  mock,
  test,
} from "node:test";
import { promisify } from "node:util";
import session from "express-session";
import { createApp } from "../src/app.js";
import User from "../src/models/User.js";
import { passwordMatches } from "../src/password.js";
import { connectTestDatabase, dropTestDatabase, listen } from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("POST /api/signup", { skip }, () => {
  let server;
  let sessionStore;

  // The unique index, which Mongoose builds in the background.
  before(() => User.init());

  beforeEach(async () => {
    await User.deleteMany();
    sessionStore = new session.MemoryStore();
    server = await listen(createApp({ sessionSecret: "test", sessionStore }));
  });

  afterEach(() => {
    server.close();
    mock.restoreAll();
  });

  after(dropTestDatabase);

  function signUp(body, cookie = "") {
    return fetch(`${server.url}/api/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body),
    });
  }

  async function loggedInUsers() {
    const sessions = await promisify(sessionStore.all).call(sessionStore);
    return Object.values(sessions).map((s) => s.userId);
  }

  const sam = {
    email: "sam@example.com",
    password: " Correct horse, battery 9! ".repeat(3),
  };

  test("makes an account and answers with the user and nothing else", async () => {
    const res = await signUp({ ...sam, _id: "0".repeat(24) });
    const user = await User.findOne({ email: sam.email });

    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), {
      user: { id: user.id, email: "sam@example.com" },
    });
    assert.notEqual(user.id, "0".repeat(24));
  });

  test("logs the new user in", async () => {
    const res = await signUp(sam);
    const { user } = await res.json();

    assert.match(res.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    assert.deepEqual(await loggedInUsers(), [user.id]);
  });

  test("stores a hash and not the password", async () => {
    await signUp(sam);
    const user = await User.findOne({ email: sam.email }).lean();

    assert.ok(!JSON.stringify(user).includes(sam.password));
    assert.ok(await passwordMatches(sam.password, user.passwordHash));
  });

  test("trims the email and makes it lower case", async () => {
    const email = " Sam.O+2@My-Mail2.Example.COM ";
    const res = await signUp({ ...sam, email });

    assert.equal((await res.json()).user.email, "sam.o+2@my-mail2.example.com");
  });

  test("refuses an email that has an account, however it's typed", async () => {
    await signUp(sam);
    const res = await signUp({ ...sam, email: " SAM@example.com" });

    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), {
      error: "Some fields need fixing.",
      fields: { email: "That email already has an account." },
    });
    assert.equal(res.headers.get("set-cookie"), null);
  });

  test("makes one account when the form is sent twice at once", async () => {
    const replies = await Promise.all([signUp(sam), signUp(sam)]);

    assert.deepEqual(replies.map((res) => res.status).sort(), [201, 409]);
    assert.equal(await User.countDocuments(), 1);
  });

  test("replaces a session the visitor already had", async () => {
    const first = await signUp(sam);
    const [oldCookie] = first.headers.get("set-cookie").split(";");
    const alex = { ...sam, email: "alex@example.com" };
    const second = await signUp(alex, oldCookie);
    const { user } = await second.json();

    assert.notEqual(second.headers.get("set-cookie").split(";")[0], oldCookie);
    assert.deepEqual(await loggedInUsers(), [user.id]);
  });

  test("answers 500 when the session can't be saved", async () => {
    mock.method(console, "error", () => {});
    const fail = (id, data, done) => done(new Error("store is down"));
    mock.method(sessionStore, "set", fail, { times: 1 });
    const res = await signUp(sam);

    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), {
      error: "Something went wrong on our end.",
    });
    assert.equal(res.headers.get("set-cookie"), null);
    assert.deepEqual(await loggedInUsers(), []);
  });

  test("answers 500 when the account can't be saved", async () => {
    mock.method(console, "error", () => {});
    mock.method(User, "create", async () => {
      throw new Error("database is down");
    });
    const res = await signUp(sam);

    assert.equal(res.status, 500);
    assert.equal(res.headers.get("set-cookie"), null);
  });

  test("refuses an email that ends in an invisible character", async () => {
    const res = await signUp({ ...sam, email: "sam@example.com\u200b" });

    assert.equal(res.status, 400);
  });

  test("refuses an email over 254 characters", async () => {
    const res = await signUp({
      ...sam,
      email: `${"a".repeat(243)}@example.com`,
    });

    assert.equal(res.status, 400);
  });

  test("counts 8 characters as long enough and 7 as too short", async () => {
    const short = await signUp({ ...sam, password: "1234567" });
    const enough = await signUp({ ...sam, password: "12345678" });

    assert.equal(short.status, 400);
    assert.deepEqual((await short.json()).fields, {
      password: "Use at least 8 characters.",
    });
    assert.equal(enough.status, 201);
  });

  const notEmails = [
    "sam",
    "sam@",
    "@example.com",
    "sam@example",
    "a b@c.d",
    "sam@example.com,al@example.com",
    "a@b@c.d",
    42,
    { $gt: "" },
  ];
  for (const email of notEmails) {
    test(`refuses ${JSON.stringify(email)} as an email`, async () => {
      const res = await signUp({ ...sam, email });

      assert.equal(res.status, 400);
      assert.deepEqual(Object.keys((await res.json()).fields), ["email"]);
      assert.equal(await User.countDocuments(), 0);
    });
  }

  for (const password of [12345678, { length: 9 }]) {
    test(`refuses ${JSON.stringify(password)} as a password`, async () => {
      const res = await signUp({ ...sam, password });

      assert.equal(res.status, 400);
      assert.deepEqual(Object.keys((await res.json()).fields), ["password"]);
      assert.equal(await User.countDocuments(), 0);
    });
  }

  test("reports both fields when nothing is sent", async () => {
    const res = await fetch(`${server.url}/api/signup`, { method: "POST" });

    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), {
      error: "Some fields need fixing.",
      fields: {
        email: "Enter an email address like sam@example.com.",
        password: "Use at least 8 characters.",
      },
    });
  });
});
