import { Router } from "express";
import { today } from "../dates.js";
import Habit, { oldestFirst } from "../models/Habit.js";
import User from "../models/User.js";
import { checkOffDates, countStreak, monthOf } from "../streaks.js";

const router = Router();

// What a friend with the link sees, without logging in: this month of every
// habit that isn't archived. Only what the page shows, and nothing about the
// account.
router.get("/:token", async (req, res) => {
  const user = await User.exists({ shareToken: req.params.token });
  if (!user) {
    return res.status(404).json({
      error: "This link doesn't work. Sharing may have been turned off.",
    });
  }

  // Today and this month are the friend's, like everywhere else.
  const timeZone = req.get("Time-Zone");
  const date = today(timeZone);
  const month = date.slice(0, 7);
  const habits = await Habit.find({
    userId: user._id,
    // Not false: habits saved before archiving existed don't have the field.
    archived: { $ne: true },
  }).sort(oldestFirst);
  const checkedOff = await checkOffDates(habits);

  res.json({
    month,
    today: date,
    habits: habits.map((habit) => {
      const dates = checkedOff.get(habit.id);
      const added = today(timeZone, habit.createdAt);
      return {
        name: habit.name,
        days: habit.days,
        streak: countStreak(habit, dates, date),
        calendar: monthOf(habit, dates, month, { date, added }),
      };
    }),
  });
});

export default router;
