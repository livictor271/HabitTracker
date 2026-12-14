import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import PasswordReset from "../src/models/PasswordReset.js";
import User from "../src/models/User.js";
import {
  connectTestDatabase,
  dropTestDatabase,
  listen,
  visitor,
} from "./helpers.js";

const { skip } = await connectTestDatabase();

describe("resetting a forgotten password", { skip }, () => {
  const sam = { email: "sam@example.com", password: "correct horse" };
  const newPassword = "battery staple";
  const deadLink = { error: "This link has expired or was already used." };
  const tooShort = {
    error: "Some fields need fixing.",
    fields: { password: "Use at least 8 characters." },
  };
  let server;
  let sessionStore;
  // What the app hands over to be sent, and what does the sending.
  let sent;
  let send;

  before(async () => {
    // The links in the emails go to the dev server unless one is set.
    delete process.env.APP_URL;
    delete process.env.RENDER_EXTERNAL_URL;
    // The store the app really uses, so ending sessions is tested on it. It
    // needs telling which database, or it would use the one in MONGODB_URI.
    sessionStore = MongoStore.create({
      client: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
    });
    await sessionStore.collectionP;
    const app = createApp({
      sessionSecret: "test",
      sessionStore,
      sendEmail: (email) => send(email),
    });
    server = await listen(app);
  });

  beforeEach(async () => {
    sent = [];
    send = async (email) => {
      sent.push(email);
    };
    await Promise.all([User.deleteMany(), PasswordReset.deleteMany()]);
    await visitor(server.url)("POST", "/api/signup", sam);
  });

  after(async () => {
    server.close();
    await dropTestDatabase();
  });

  // Asks for a link from a browser that isn't logged in, like the forgot
  // password page.
  const ask = (email = sam.email) =>
    visitor(server.url)("POST", "/api/password-reset", { email });

  // The token at the end of the link in the newest email.
  function lastToken() {
    const [, token] = sent.at(-1).text.match(/\/reset-password\/([\w-]+)/);
    return token;
  }

  async function newToken() {
    await ask();
    return lastToken();
  }

  // What the page the link opens asks first.
  const check = (token) =>
    visitor(server.url)("GET", `/api/password-reset/${token}`);

  // Saves a new password from the link, in a browser of its own unless one is
  // given.
  const choose = (token, password = newPassword, who = visitor(server.url)) =>
    who("POST", `/api/password-reset/${token}`, { password });

  async function logIn(password = sam.password) {
    const call = visitor(server.url);
    const { status } = await call("POST", "/api/login", { ...sam, password });
    return { status, call };
  }

  const whoIs = async (call) => (await call("GET", "/api/me")).body.user;

  // How sendEmail fails when Brevo turns an email down, like before the
  // account is activated.
  const turnedDown = async () => {
    throw Object.assign(new Error("Brevo answered 403"), { status: 403 });
  };

  // The page doesn't wait for the email, so what happens after a failed one
  // only shows a moment after the answer.
  async function until(check) {
    for (let waited = 0; !(await check()); waited += 10) {
      if (waited >= 2000) assert.fail("Still not done after 2 seconds");
      await wait(10);
    }
  }

  describe("asking for a link", () => {
    test("emails the account a link that works once, for an hour", async () => {
      const res = await ask();
      const link = `http://localhost:5173/reset-password/${lastToken()}`;

      assert.equal(res.status, 204);
      assert.deepEqual(sent, [
        {
          to: "sam@example.com",
          subject: "Reset your Habit Tracker password",
          text: [
            "Someone asked to reset the password for sam@example.com on Habit Tracker.",
            `To choose a new one, open this link. It works once, for an hour: ${link}`,
            "If it wasn't you, you can ignore this email. Your password stays the same.",
          ].join("\n\n"),
          html: [
            "<p>Someone asked to reset the password for sam@example.com on Habit Tracker.</p>",
            `<p><a href="${link}">Choose a new password</a>. The link works once, for an hour.</p>`,
            "<p>If it wasn't you, you can ignore this email. Your password stays the same.</p>",
          ].join("\n"),
        },
      ]);
    });

    test("an email without an account gets the same answer and no email", async () => {
      const withAccount = await ask();
      const without = await ask("nobody@example.com");

      assert.equal(sent.length, 1);
      for (const res of [withAccount, without]) {
        assert.equal(res.status, 204);
        assert.equal(res.body, null);
        assert.equal(res.setCookie, null);
      }
    });

    test("the email can be typed with capitals and spaces", async () => {
      await ask(" Sam@Example.COM ");

      assert.deepEqual(
        sent.map((email) => email.to),
        ["sam@example.com"],
      );
    });

    const notEmails = [undefined, null, "", "sam", "sam@example", 42];
    for (const email of [...notEmails, { $gt: "" }]) {
      test(`turns down ${JSON.stringify(email)} as an email`, async () => {
        // Not ask(), which fills in Sam's email when it's undefined.
        const res = await visitor(server.url)("POST", "/api/password-reset", {
          email,
        });

        assert.equal(res.status, 400);
        assert.deepEqual(res.body, {
          error: "Some fields need fixing.",
          fields: { email: "Enter an email address like sam@example.com." },
        });
        assert.deepEqual(sent, []);
      });
    }

    test("sends nothing more while three links are waiting", async () => {
      for (let i = 0; i < 4; i++) assert.equal((await ask()).status, 204);
      assert.equal(sent.length, 3);

      await choose(lastToken());
      await ask();
      assert.equal(sent.length, 4);
    });

    test("only a hash of the link is stored", async () => {
      const token = await newToken();
      const stored = await PasswordReset.findOne().lean();

      assert.doesNotMatch(JSON.stringify(stored), new RegExp(token));
      assert.match(stored.tokenHash, /^[\da-f]{64}$/);
    });

    test("an email that fails to send doesn't change the answer", async (t) => {
      const logged = t.mock.method(console, "error", () => {});
      send = turnedDown;
      const res = await ask();

      assert.equal(res.status, 204);
      await until(() => logged.mock.callCount() > 0);
      assert.deepEqual(logged.mock.calls[0].arguments, [
        "Could not send a password reset email: Brevo answered 403",
      ]);
    });

    test("a link whose email Brevo turned down doesn't count toward the three", async (t) => {
      t.mock.method(console, "error", () => {});
      const working = send;
      send = turnedDown;
      for (let i = 0; i < 3; i++) await ask();
      await until(async () => (await PasswordReset.countDocuments()) === 0);

      send = working;
      await ask();
      assert.equal(sent.length, 1);
    });

    test("a link whose email timed out still works, as it may have gone out", async (t) => {
      const logged = t.mock.method(console, "error", () => {});
      // Brevo took the email but answered too late.
      send = async (email) => {
        sent.push(email);
        throw new DOMException(
          "The operation was aborted due to timeout",
          "TimeoutError",
        );
      };
      await ask();
      await until(() => logged.mock.callCount() > 0);

      assert.equal((await check(lastToken())).status, 200);
      assert.equal(await PasswordReset.countDocuments(), 1);
    });
  });

  describe("opening the link", () => {
    test("a link that works answers with the account's email", async () => {
      const res = await check(await newToken());

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { email: "sam@example.com" });
    });

    test("a made-up link is dead", async () => {
      for (const token of ["nope", "x".repeat(32)]) {
        const res = await check(token);

        assert.equal(res.status, 404);
        assert.deepEqual(res.body, deadLink);
      }
    });

    test("a link dies an hour after it was sent", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
      const token = await newToken();

      t.mock.timers.tick(60 * 60 * 1000 - 1);
      assert.equal((await check(token)).status, 200);
      t.mock.timers.tick(1);
      assert.deepEqual((await check(token)).body, deadLink);
      assert.equal((await choose(token)).status, 404);
      assert.equal((await logIn(newPassword)).status, 401);
    });
  });

  describe("choosing a new password", () => {
    test("saving logs you in", async () => {
      const browser = visitor(server.url);
      const res = await choose(await newToken(), newPassword, browser);
      const user = await User.findOne();

      assert.equal(res.status, 200);
      assert.deepEqual(res.body, {
        user: { id: user.id, email: "sam@example.com" },
      });
      assert.deepEqual(await whoIs(browser), res.body.user);
    });

    test("the new password works and the old one doesn't", async () => {
      await choose(await newToken());

      assert.equal((await logIn(newPassword)).status, 200);
      assert.equal((await logIn(sam.password)).status, 401);
    });

    test("a link works once", async () => {
      const token = await newToken();
      await choose(token);
      const again = await choose(token, "another password");

      assert.equal(again.status, 404);
      assert.deepEqual(again.body, deadLink);
      assert.deepEqual((await check(token)).body, deadLink);
      assert.equal((await logIn("another password")).status, 401);
    });

    test("logs the account out everywhere but the browser that saved it", async () => {
      const { call: laptop } = await logIn();
      const { call: phone } = await logIn();
      await choose(await newToken(), newPassword, laptop);

      assert.equal((await whoIs(laptop)).email, "sam@example.com");
      assert.equal(await whoIs(phone), null);
      assert.equal((await phone("GET", "/api/habits")).status, 401);
    });

    test("the other devices can log in again with the new password", async () => {
      const { call: phone } = await logIn();
      await choose(await newToken());
      const again = await logIn(newPassword);

      assert.equal(await whoIs(phone), null);
      assert.equal((await again.call("GET", "/api/habits")).status, 200);
    });

    test("other accounts stay logged in", async () => {
      const lee = visitor(server.url);
      await lee("POST", "/api/signup", { ...sam, email: "lee@example.com" });
      await choose(await newToken());

      assert.equal((await whoIs(lee)).email, "lee@example.com");
    });

    test("accounts and sessions from before resets still count", async () => {
      const { call } = await logIn();
      // Saved before the number existed, so neither one has it.
      await User.collection.updateMany({}, { $unset: { passwordVersion: 1 } });
      const [, signed] = (await call("GET", "/api/me")).cookie.split("=");
      const id = decodeURIComponent(signed).slice(2).split(".")[0];
      const get = promisify(sessionStore.get).bind(sessionStore);
      const set = promisify(sessionStore.set).bind(sessionStore);
      const { passwordVersion, ...old } = await get(id);
      await set(id, old);

      assert.equal(passwordVersion, 0);
      assert.equal((await whoIs(call)).email, "sam@example.com");
      assert.equal((await call("GET", "/api/habits")).status, 200);
    });

    for (const password of ["short", "1234567", 12345678, null, undefined]) {
      test(`turns down ${JSON.stringify(password)} and the link still works`, async () => {
        const token = await newToken();
        // Not choose(), which fills in a good password when it's undefined.
        const res = await visitor(server.url)(
          "POST",
          `/api/password-reset/${token}`,
          { password },
        );

        assert.equal(res.status, 400);
        assert.deepEqual(res.body, tooShort);
        assert.equal((await check(token)).status, 200);
        assert.equal((await logIn()).status, 200);
      });
    }

    test("using one link kills the account's other links", async () => {
      const first = await newToken();
      const second = await newToken();
      await choose(second);

      assert.deepEqual((await check(first)).body, deadLink);
      assert.equal((await choose(first, "another password")).status, 404);
    });

    // With a time limit, so it fails instead of waiting forever if the first
    // save never gets as far as being held.
    test(
      "two tabs saving at once can't both use the link",
      { timeout: 10 * 1000 },
      async (t) => {
        const token = await newToken();
        // The first save is held right after it takes the link, until the second
        // has its answer. Left to chance, the two would hardly ever overlap.
        const tookLink = Promise.withResolvers();
        const letGo = Promise.withResolvers();
        const { findByIdAndUpdate } = User;
        let saves = 0;
        t.mock.method(User, "findByIdAndUpdate", async function (...args) {
          saves += 1;
          if (saves === 1) {
            tookLink.resolve();
            await letGo.promise;
          }
          return findByIdAndUpdate.apply(this, args);
        });

        const first = choose(token, "first password");
        await tookLink.promise;
        const second = await choose(token, "second password");
        letGo.resolve();

        assert.equal((await first).status, 200);
        assert.equal(second.status, 404);
        assert.deepEqual(second.body, deadLink);
        assert.equal((await logIn("first password")).status, 200);
        assert.equal((await logIn("second password")).status, 401);
      },
    );
  });
});
