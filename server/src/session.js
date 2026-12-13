import { promisify } from "node:util";
import User from "./models/User.js";

export const SESSION_COOKIE = "habit-tracker";

// A new session id, in case someone planted the old one. Saved before we answer,
// because a save that fails later would still look like a success.
export async function startSession(req, user) {
  await promisify(req.session.regenerate).call(req.session);
  req.session.userId = user.id;
  req.session.passwordVersion = user.passwordVersion;
  try {
    await promisify(req.session.save).call(req.session);
  } catch (err) {
    // Or express-session tries again by itself and logs them in after all.
    req.session = null;
    throw err;
  }
}

export async function endSession(req, res) {
  // A form on another site can post here too, but without the cookie.
  if (!req.session.userId) return;
  await promisify(req.session.destroy).call(req.session);
  res.clearCookie(SESSION_COOKIE);
}

// Whoever is logged in, or null. A session started before the password was
// last reset is ended here, which is how a reset logs the account out
// everywhere else.
export async function loggedInUser(req) {
  // Sessions from before resets existed don't have the number.
  const { userId, passwordVersion = 0 } = req.session;
  if (!userId) return null;
  const user = await User.findById(userId);
  if (user && user.passwordVersion === passwordVersion) return user;
  await promisify(req.session.destroy).call(req.session);
  return null;
}

export async function requireLogin(req, res, next) {
  if (await loggedInUser(req)) return next();
  res.status(401).json({ error: "Log in first." });
}
