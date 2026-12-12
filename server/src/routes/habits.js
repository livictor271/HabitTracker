import { Router } from "express";
import mongoose from "mongoose";
import { today, weekday } from "../dates.js";
import CheckIn from "../models/CheckIn.js";
import Habit, { oldestFirst } from "../models/Habit.js";

const MAX_NAME_LENGTH = 60;
const DUPLICATE_KEY = 11000;
const NOT_YOURS = { error: "That habit isn't on your account." };

const router = Router();

router.get("/", async (req, res) => {
  const { userId } = req.session;
  const habits = await Habit.find({ userId }).sort(oldestFirst);
  res.json({ habits: habits.map(listed) });
});

router.post("/", async (req, res) => {
  const { fields, name, days } = readHabit(req.body);
  if (fields) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  const habit = await Habit.create({ userId: req.session.userId, name, days });
  res.status(201).json({ habit });
});

router.put("/:id", async (req, res) => {
  const { fields, name, days } = readHabit(req.body);
  if (fields) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  // One update, not find then save. Mongoose refuses the second of two saves
  // that overlap, which a double click or a second tab can cause.
  const habit = await Habit.findOneAndUpdate(
    ownHabit(req),
    { name, days },
    { returnDocument: "after" },
  );
  if (!habit) return res.status(404).json(NOT_YOURS);
  res.json({ habit });
});

router.put("/:id/archive", setArchived(true));
router.delete("/:id/archive", setArchived(false));

router.put("/:id/checkins/:date", onTodayList, async (req, res) => {
  const { habit } = res.locals;
  try {
    await CheckIn.create({ habitId: habit._id, date: req.params.date });
  } catch (err) {
    // Already checked off, by a double tap or in another tab.
    if (err.code !== DUPLICATE_KEY) throw err;
  }
  res.json({ habit: { ...habit.toJSON(), done: true } });
});

router.delete("/:id/checkins/:date", onTodayList, async (req, res) => {
  const { habit } = res.locals;
  await CheckIn.deleteOne({ habitId: habit._id, date: req.params.date });
  res.json({ habit: { ...habit.toJSON(), done: false } });
});

// Checking off and undoing only work on the Today list the page is showing.
// Leaves the habit in res.locals.habit.
async function onTodayList(req, res, next) {
  const habit = await Habit.findOne(ownHabit(req));
  if (!habit) return res.status(404).json(NOT_YOURS);

  // The page sends the date it is showing. When that isn't today any more, the
  // tap was meant for another day and mustn't count for this one. A habit that's
  // archived or not due isn't on today's list either.
  const { date } = req.params;
  const isToday = date === today(req.get("Time-Zone"));
  const isListed = !habit.archived && habit.days.includes(weekday(date));
  if (!isToday || !isListed) {
    return res
      .status(409)
      .json({ error: "This list is out of date. Load it again." });
  }

  res.locals.habit = habit;
  next();
}

// Archiving takes a habit off the Today list and keeps its check-offs.
// Restoring puts it back.
function setArchived(archived) {
  return async (req, res) => {
    const habit = await Habit.findOneAndUpdate(
      ownHabit(req),
      { archived },
      { returnDocument: "after" },
    );
    if (!habit) return res.status(404).json(NOT_YOURS);
    res.json({ habit: listed(habit) });
  };
}

// A habit as the habit list shows it, which says whether it's archived.
function listed(habit) {
  return { ...habit.toJSON(), archived: habit.archived };
}

// Matches the habit in the URL, and only if it belongs to whoever is logged in.
// An id that can't be one matches nothing.
function ownHabit(req) {
  const { id } = req.params;
  const _id = mongoose.isObjectIdOrHexString(id) ? id : null;
  return { _id, userId: req.session.userId };
}

// The name and days in a request body, for adding a habit and for editing one.
// When they can't be used, the messages come back instead, by field.
function readHabit(body) {
  const { name, days } = body ?? {};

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
  if (Object.keys(fields).length > 0) return { fields };

  return { name, days: [...new Set(days)].sort() };
}

function isDay(value) {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

export default router;
