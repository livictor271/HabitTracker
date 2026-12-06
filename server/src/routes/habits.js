import { Router } from "express";
import mongoose from "mongoose";
import { today, weekday } from "../dates.js";
import CheckIn from "../models/CheckIn.js";
import Habit from "../models/Habit.js";

const MAX_NAME_LENGTH = 60;
const DUPLICATE_KEY = 11000;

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

router.put("/:id/checkins/:date", async (req, res) => {
  const { id, date } = req.params;

  const habit = mongoose.isObjectIdOrHexString(id)
    ? await Habit.findOne({ _id: id, userId: req.session.userId })
    : null;
  if (!habit) {
    return res.status(404).json({ error: "That habit isn't on your account." });
  }

  // The page sends the date it is showing. When that isn't today any more, the
  // tap was meant for another day and mustn't count for this one.
  const isToday = date === today(req.get("Time-Zone"));
  if (!isToday || !habit.days.includes(weekday(date))) {
    return res
      .status(409)
      .json({ error: "This list is out of date. Load it again." });
  }

  try {
    await CheckIn.create({ habitId: habit._id, date });
  } catch (err) {
    // Already checked off, by a double tap or in another tab.
    if (err.code !== DUPLICATE_KEY) throw err;
  }
  res.json({ habit: { ...habit.toJSON(), done: true } });
});

function isDay(value) {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

export default router;
