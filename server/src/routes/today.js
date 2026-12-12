import { Router } from "express";
import { today, weekday } from "../dates.js";
import CheckIn from "../models/CheckIn.js";
import Habit, { oldestFirst } from "../models/Habit.js";

const router = Router();

router.get("/", async (req, res) => {
  const date = today(req.get("Time-Zone"));

  const habits = await Habit.find({
    userId: req.session.userId,
    days: weekday(date),
  }).sort(oldestFirst);
  const checkIns = await CheckIn.find({
    habitId: { $in: habits.map((habit) => habit._id) },
    date,
  });
  const done = new Set(checkIns.map((checkIn) => String(checkIn.habitId)));

  res.json({
    date,
    habits: habits.map((habit) => ({
      ...habit.toJSON(),
      done: done.has(habit.id),
    })),
  });
});

export default router;
