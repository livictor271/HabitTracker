import { randomBytes } from "node:crypto";
import { Router } from "express";
import User from "../models/User.js";

// 192 random bits, so a link can't be guessed, and nothing in it comes from
// the email or the habits.
const TOKEN_BYTES = 24;

const router = Router();

// Whether the user's habits are shared: the token in the link, or null.
router.get("/", async (req, res) => {
  const user = await User.findById(req.session.userId);
  res.json({ token: user?.shareToken ?? null });
});

// Turns sharing on. When it's on already, the link stays the same.
router.put("/", async (req, res) => {
  const { userId } = req.session;
  // Only while it's off, so two taps at once can't make two links.
  const user =
    (await User.findOneAndUpdate(
      { _id: userId, shareToken: null },
      { shareToken: randomBytes(TOKEN_BYTES).toString("base64url") },
      { returnDocument: "after" },
    )) ?? (await User.findById(userId));
  res.json({ token: user?.shareToken ?? null });
});

// Turns sharing off, which kills the link. Turning it on again makes a new one.
router.delete("/", async (req, res) => {
  await User.updateOne(
    { _id: req.session.userId },
    { $unset: { shareToken: 1 } },
  );
  res.json({ token: null });
});

export default router;
