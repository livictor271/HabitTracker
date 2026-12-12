import { Router } from "express";
import { today, weekday } from "../dates.js";
import Habit, { oldestFirst } from "../models/Habit.js";
import { checkOffDates, countStreak } from "../streaks.js";

const router = Router();

router.get("/", async (req, res) => {
  const date = today(req.get("Time-Zone"));

  const habits = await Habit.find({
    userId: req.session.userId,
    days: weekday(date),
    // Not false: habits saved before archiving existed don't have the field.
    archived: { $ne: true },
  }).sort(oldestFirst);
  const checkedOff = await checkOffDates(habits);

  res.json({
    date,
    habits: habits.map((habit) => {
      const dates = checkedOff.get(habit.id);
      return {
        ...habit.toJSON(),
        done: dates.has(date),
        streak: countStreak(habit, dates, date),
      };
    }),
  });
});

export default router;
