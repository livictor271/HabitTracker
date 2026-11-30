import assert from "node:assert/strict";
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  test,
} from "node:test";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import User from "../src/models/User.js";
import { hashPassword } from "../src/password.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("logging in and out", { skip }, () => {
  const sam = { email: "sam@example.com", password: "correct horse" };
  let passwordHash;
  let server;
  let sessionStore;
  let user;

  before(async () => {
    await User.init();
    passwordHash = await hashPassword(sam.password);
    // The store the app really uses. It needs telling which database, or it would
    // use the one in MONGODB_URI.
    sessionStore = MongoStore.create({
      client: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      touchAfter: 60,
    });
    await sessionStore.collectionP;
  });

  beforeEach(async () => {
    await User.deleteMany();
    const created = await User.create({ email: sam.email, passwordHash });
    user = { id: created.id, email: sam.email };
    server = await listen(createApp({ sessionSecret: "test", sessionStore }));
  });

  afterEach(() => server.close());

  after(dropTestDatabase);

  async function loggedIn() {
    const call = visitor(server.url);
    await call("POST", "/api/login", sam);
    return call;
  }

  test("log in answers with the user and nothing else", async () => {
    const call = visitor(server.url);
    const res = await call("POST", "/api/login", sam);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { user });
    assert.match(res.setCookie, /HttpOnly; SameSite=Lax/);
  });

  test("the cookie is Secure when the visitor is on HTTPS", async () => {
    const logIn = (headers) =>
      fetch(`${server.url}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(sam),
      });
    const https = await logIn({ "X-Forwarded-Proto": "https" });
    const http = await logIn();

    assert.match(https.headers.get("set-cookie"), /; Secure/);
    assert.doesNotMatch(http.headers.get("set-cookie"), /; Secure/);
  });

  test("the email can be typed with capitals and spaces", async () => {
    const call = visitor(server.url);
    const res = await call("POST", "/api/login", {
      ...sam,
      email: " Sam@Example.COM ",
    });

    assert.equal(res.status, 200);
  });

  test("a wrong password and an unknown email get the same answer", async () => {
    const call = visitor(server.url);
    const wrong = await call("POST", "/api/login", {
      ...sam,
      password: "Correct horse",
    });
    const unknown = await call("POST", "/api/login", {
      ...sam,
      email: "alex@example.com",
    });

    for (const res of [wrong, unknown]) {
      assert.equal(res.status, 401);
      assert.deepEqual(res.body, { error: "Wrong email or password." });
      assert.equal(res.setCookie, null);
    }
  });

  for (const bad of [undefined, "", 42, null, { $gt: "" }, ["x"]]) {
    test(`${JSON.stringify(bad)} never logs anyone in`, async () => {
      const call = visitor(server.url);
      const asEmail = await call("POST", "/api/login", { ...sam, email: bad });
      const asPassword = await call("POST", "/api/login", {
        ...sam,
        password: bad,
      });

      assert.equal(asEmail.status, 401);
      assert.equal(asPassword.status, 401);
      assert.deepEqual((await call("GET", "/api/me")).body, { user: null });
    });
  }

  test("log in without a body is a 401", async () => {
    const res = await fetch(`${server.url}/api/login`, { method: "POST" });

    assert.equal(res.status, 401);
  });

  test("log in replaces a session the visitor already had", async () => {
    const call = await loggedIn();
    const { cookie: oldCookie } = await call("GET", "/api/me");
    const { cookie } = await call("POST", "/api/login", sam);

    assert.notEqual(cookie, oldCookie);
    const old = await fetch(`${server.url}/api/me`, {
      headers: { Cookie: oldCookie },
    });
    assert.deepEqual(await old.json(), { user: null });
  });

  test("me is the logged in user, or null", async () => {
    const stranger = await visitor(server.url)("GET", "/api/me");
    const member = await (await loggedIn())("GET", "/api/me");

    assert.deepEqual(stranger.body, { user: null });
    assert.equal(stranger.setCookie, null);
    assert.deepEqual(member.body, { user });
  });

  test("me is null when the account is gone", async () => {
    const call = await loggedIn();
    await User.deleteMany();

    assert.deepEqual((await call("GET", "/api/me")).body, { user: null });
  });

  test("using the app keeps you logged in", async () => {
    const call = await loggedIn();

    assert.match((await call("GET", "/api/me")).setCookie, /Expires=/);
  });

  test("log out ends the session, even for a copy of its cookie", async () => {
    const call = await loggedIn();
    const { cookie } = await call("GET", "/api/me");
    const res = await call("POST", "/api/logout");

    assert.equal(res.status, 204);
    assert.match(res.setCookie, /^habit-tracker=;.*Expires=Thu, 01 Jan 1970/);
    assert.match(cookie, /^habit-tracker=/);
    const copy = await fetch(`${server.url}/api/me`, {
      headers: { Cookie: cookie },
    });
    assert.deepEqual(await copy.json(), { user: null });
  });

  test("log out leaves your other devices logged in", async () => {
    const laptop = await loggedIn();
    const phone = await loggedIn();
    await laptop("POST", "/api/logout");

    assert.deepEqual((await phone("GET", "/api/me")).body, { user });
  });

  test("log out is fine when nobody is logged in", async () => {
    const res = await visitor(server.url)("POST", "/api/logout");

    assert.equal(res.status, 204);
  });

  const guarded = [
    ["GET", "/api/habits"],
    ["POST", "/api/habits"],
    ["PUT", "/api/habits/h1"],
    ["PUT", "/api/habits/h1/checkins/2026-11-30"],
    ["GET", "/api/today"],
    ["GET", "/API/Habits/"],
  ];
  for (const [method, path] of guarded) {
    test(`${method} ${path} needs you to be logged in`, async () => {
      const stranger = await visitor(server.url)(method, path);
      const member = await (await loggedIn())(method, path);

      assert.equal(stranger.status, 401);
      assert.deepEqual(stranger.body, { error: "Log in first." });
      assert.notEqual(member.status, 401);
    });
  }

  test("a route that needs you logged in refuses you after log out", async () => {
    const call = await loggedIn();
    await call("POST", "/api/logout");

    assert.equal((await call("GET", "/api/today")).status, 401);
  });
});
