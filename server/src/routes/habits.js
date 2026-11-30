import { Router } from "express";
import Habit from "../models/Habit.js";

const MAX_NAME_LENGTH = 60;

const router = Router();

router.post("/", async (req, res) => {
  const { name, days } = req.body ?? {};

  const fields = {};
  if (typeof name !== "string" || name.trim() === "") {
    fields.name = "Give the habit a name.";
  } else if (name.trim().length > MAX_NAME_LENGTH) {
    fields.name = `Use at most ${MAX_NAME_LENGTH} characters.`;
  }
  if (!Array.isArray(days) || days.length === 0) {
    fields.days = "Pick at least one day.";
  } else if (!days.every(isDay)) {
    fields.days = "Days are numbers from 0 (Sunday) to 6 (Saturday).";
  }
  if (Object.keys(fields).length > 0) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  const habit = await Habit.create({
    userId: req.session.userId,
    name,
    days: [...new Set(days)].sort(),
  });
  res.status(201).json({ habit });
});

function isDay(value) {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

export default router;
