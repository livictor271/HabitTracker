import { promisify } from "node:util";
import { Router } from "express";
import User from "../models/User.js";
import { hashPassword } from "../password.js";

const MIN_PASSWORD_LENGTH = 8;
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
    const error = "That email already has an account.";
    return res.status(409).json({ error, fields: { email: error } });
  }

  await startSession(req, user);
  res.status(201).json({ user });
});

function isEmail(value) {
  if (typeof value !== "string") return false;
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// A new session id, so one someone planted before is useless. Saved before we
// answer, because a save that fails later would still look like a success.
async function startSession(req, user) {
  await promisify(req.session.regenerate).call(req.session);
  req.session.userId = user.id;
  await promisify(req.session.save).call(req.session);
}

export default router;
