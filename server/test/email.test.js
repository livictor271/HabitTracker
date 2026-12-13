import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { sendEmail } from "../src/email.js";

const email = {
  to: "sam@example.com",
  subject: "Reminder: Gym",
  text: "Gym is due today and isn't checked off yet.",
  html: "<p>Gym is due today and isn't checked off yet.</p>",
};

// Each test sets the ones it needs, so a key in server/.env can't send a real
// email from here.
beforeEach(() => {
  delete process.env.BREVO_API_KEY;
  delete process.env.EMAIL_FROM;
});

test("without an API key, the email is printed instead of sent", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Not in a test");
  });
  const printed = t.mock.method(console, "log", () => {});
  await sendEmail(email);

  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(
    printed.mock.calls.map((call) => call.arguments),
    [
      [
        "Email to sam@example.com: Reminder: Gym\nGym is due today and isn't checked off yet.\n",
      ],
    ],
  );
});

test("with an API key, the email goes to Brevo", async (t) => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.EMAIL_FROM = "reminders@example.com";
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ messageId: "<1@example.com>" }, { status: 201 }),
  );
  const timeout = t.mock.method(AbortSignal, "timeout");
  await sendEmail(email);

  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(options.method, "POST");
  assert.deepEqual(options.headers, {
    "api-key": "test-key",
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  assert.deepEqual(JSON.parse(options.body), {
    sender: { name: "Habit Tracker", email: "reminders@example.com" },
    to: [{ email: "sam@example.com" }],
    subject: "Reminder: Gym",
    htmlContent: email.html,
    textContent: email.text,
  });
  // Gives up after 10 seconds.
  assert.deepEqual(timeout.mock.calls[0].arguments, [10 * 1000]);
  assert.equal(options.signal, timeout.mock.calls[0].result);
});

test("an email Brevo turns down fails with what Brevo said", async (t) => {
  process.env.BREVO_API_KEY = "wrong-key";
  process.env.EMAIL_FROM = "reminders@example.com";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { message: "Key not found", code: "unauthorized" },
      { status: 401 },
    ),
  );

  await assert.rejects(sendEmail(email), {
    message:
      'Brevo answered 401: {"message":"Key not found","code":"unauthorized"}',
    status: 401,
  });
});
