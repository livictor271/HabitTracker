import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { appUrl, escapeHtml } from "../email.js";
import PasswordReset from "../models/PasswordReset.js";
import User from "../models/User.js";
import { hashPassword, passwordMatches } from "../password.js";
import { endSession, loggedInUser, startSession } from "../session.js";

const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_RULE = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
const MAX_EMAIL_LENGTH = 254;
// What browsers accept in an email input, plus a dot in the domain.
const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;
const NOT_AN_EMAIL = "Enter an email address like sam@example.com.";
const DUPLICATE_KEY = 11000;
const ONE_HOUR = 60 * 60 * 1000;
// Asking again while this many links are waiting sends nothing, so the forgot
// password page can't be used to flood someone's inbox.
const MAX_WAITING_LINKS = 3;
const DEAD_LINK = { error: "This link has expired or was already used." };

const router = Router();

router.post("/signup", async (req, res) => {
  const { email, password } = req.body ?? {};

  const fields = {};
  if (!isEmail(email)) fields.email = NOT_AN_EMAIL;
  if (!isLongEnough(password)) fields.password = PASSWORD_RULE;
  if (Object.keys(fields).length > 0) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await User.create({ email, passwordHash });
  } catch (err) {
    if (err.code !== DUPLICATE_KEY) throw err;
    fields.email = "That email already has an account.";
    return res.status(409).json({ error: "Some fields need fixing.", fields });
  }

  await startSession(req, user);
  res.status(201).json({ user });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};

  // Anything but a string could be a query, like { $gt: "" }, and match someone.
  const user =
    typeof email === "string" && typeof password === "string"
      ? await User.findOne({ email })
      : null;
  if (!user || !(await passwordMatches(password, user.passwordHash))) {
    return res.status(401).json({ error: "Wrong email or password." });
  }

  await startSession(req, user);
  res.json({ user });
});

router.post("/logout", async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

router.get("/me", async (req, res) => {
  res.json({ user: await loggedInUser(req) });
});

// The forgot password page. It gets the same answer whether or not the email
// has an account, so nobody can use it to find out who has one.
router.post("/password-reset", async (req, res) => {
  const { email } = req.body ?? {};
  if (!isEmail(email)) {
    return res.status(400).json({
      error: "Some fields need fixing.",
      fields: { email: NOT_AN_EMAIL },
    });
  }

  const user = await User.findOne({ email });
  if (user && (await waitingLinks(user)) < MAX_WAITING_LINKS) {
    const token = randomBytes(24).toString("base64url");
    await PasswordReset.create({
      userId: user._id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + ONE_HOUR),
    });
    // Not waited for. Brevo can take a second, and a slower answer would give
    // away that the email has an account.
    sendLink(req.app.locals.sendEmail, user.email, token).catch((err) => {
      console.error(`Could not delete a password reset link: ${err.message}`);
    });
  }
  res.status(204).end();
});

// The page the link opens asks first, so a dead link says so straight away.
router.get("/password-reset/:token", async (req, res) => {
  const reset = await PasswordReset.findOne(liveLink(req.params.token));
  const user = reset && (await User.findById(reset.userId));
  if (!user) return res.status(404).json(DEAD_LINK);
  res.json({ email: user.email });
});

router.post("/password-reset/:token", async (req, res) => {
  const { password } = req.body ?? {};
  if (!isLongEnough(password)) {
    return res.status(400).json({
      error: "Some fields need fixing.",
      fields: { password: PASSWORD_RULE },
    });
  }

  // Hashed before the link is taken, so the link is only used up once there's
  // a password ready to save.
  const passwordHash = await hashPassword(password);
  // Found and deleted in one step, so two tabs sending it at once can't both
  // use it.
  const reset = await PasswordReset.findOneAndDelete(
    liveLink(req.params.token),
  );
  // The new passwordVersion ends every session started before. This browser
  // gets a new one below.
  const user =
    reset &&
    (await User.findByIdAndUpdate(
      reset.userId,
      { passwordHash, $inc: { passwordVersion: 1 } },
      { returnDocument: "after" },
    ));
  if (!user) return res.status(404).json(DEAD_LINK);
  // The account's other links would change the password again.
  await PasswordReset.deleteMany({ userId: user._id });

  await startSession(req, user);
  res.json({ user });
});

function isEmail(value) {
  if (typeof value !== "string") return false;
  const email = value.trim();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL.test(email);
}

function isLongEnough(password) {
  return typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH;
}

// The links for an account that haven't expired or been used.
function waitingLinks(user) {
  return PasswordReset.countDocuments({
    userId: user._id,
    expiresAt: { $gt: new Date() },
  });
}

// Matches the link with this token, if it hasn't expired.
function liveLink(token) {
  return { tokenHash: hashToken(token), expiresAt: { $gt: new Date() } };
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Emails a new link. If Brevo turns the email down (a 4xx answer), nobody has
// the link, so it's deleted and doesn't count toward the account's waiting
// links. After a timeout or a 5xx it stays, as the email may have gone out.
async function sendLink(send, to, token) {
  try {
    await send(resetEmail(to, token));
  } catch (err) {
    console.error(`Could not send a password reset email: ${err.message}`);
    const turnedDown = err.status >= 400 && err.status < 500;
    if (turnedDown) {
      await PasswordReset.deleteOne({ tokenHash: hashToken(token) });
    }
  }
}

function resetEmail(to, token) {
  const link = `${appUrl()}/reset-password/${token}`;
  return {
    to,
    subject: "Reset your Habit Tracker password",
    text: [
      `Someone asked to reset the password for ${to} on Habit Tracker.`,
      `To choose a new one, open this link. It works once, for an hour: ${link}`,
      "If it wasn't you, you can ignore this email. Your password stays the same.",
    ].join("\n\n"),
    html: [
      `<p>Someone asked to reset the password for ${escapeHtml(to)} on Habit Tracker.</p>`,
      `<p><a href="${link}">Choose a new password</a>. The link works once, for an hour.</p>`,
      "<p>If it wasn't you, you can ignore this email. Your password stays the same.</p>",
    ].join("\n"),
  };
}

export default router;
