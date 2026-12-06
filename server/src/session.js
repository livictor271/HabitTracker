import { promisify } from "node:util";

export const SESSION_COOKIE = "habit-tracker";

// A new session id, in case someone planted the old one. Saved before we answer,
// because a save that fails later would still look like a success.
export async function startSession(req, user) {
  await promisify(req.session.regenerate).call(req.session);
  req.session.userId = user.id;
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

export function requireLogin(req, res, next) {
  if (req.session.userId) return next();
  res.status(401).json({ error: "Log in first." });
}
