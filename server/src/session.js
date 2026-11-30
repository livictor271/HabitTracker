import { promisify } from "node:util";

export const SESSION_COOKIE = "habit-tracker";

// A new session id, in case someone planted the old one. Saved before we answer,
// because a save that fails later would still look like a success.
export async function startSession(req, user) {
  await promisify(req.session.regenerate).call(req.session);
  req.session.userId = user.id;
  await promisify(req.session.save).call(req.session);
}

export async function endSession(req, res) {
  await promisify(req.session.destroy).call(req.session);
  res.clearCookie(SESSION_COOKIE);
}

export function requireLogin(req, res, next) {
  if (req.session.userId) return next();
  res.status(401).json({ error: "Log in first." });
}
