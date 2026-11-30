import { Router } from "express";
import User from "../models/User.js";
import { hashPassword, passwordMatches } from "../password.js";
import { endSession, startSession } from "../session.js";

const MIN_PASSWORD_LENGTH = 8;
const MAX_EMAIL_LENGTH = 254;
// What browsers accept in an email input, plus a dot in the domain.
const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;
const DUPLICATE_KEY = 11000;

const router = Router();

router.post("/signup", async (req, res) => {
  const { email, password } = req.body ?? {};

  const fields = {};
  if (!isEmail(email)) {
    fields.email = "Enter an email address like sam@example.com.";
  }
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    fields.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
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
  const { userId } = req.session;
  res.json({ user: userId ? await User.findById(userId) : null });
});

function isEmail(value) {
  if (typeof value !== "string") return false;
  const email = value.trim();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL.test(email);
}

export default router;
