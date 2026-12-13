import { Router } from "express";
import { addDays, datesIn, shiftMonth, today, weekday } from "../dates.js";
import Habit, { oldestFirst } from "../models/Habit.js";
import { checkOffDates, dayStatus } from "../streaks.js";

// How many weeks or months a chart shows, this one included.
const PERIODS = 6;

const router = Router();

// How each habit went in each of the last weeks or months.
router.get("/", async (req, res) => {
  const { by = "week" } = req.query;
  if (by !== "week" && by !== "month") {
    return res.status(400).json({ error: "Charts go by week or by month." });
  }

  const timeZone = req.get("Time-Zone");
  const date = today(timeZone);
  const periods = by === "week" ? lastWeeks(date) : lastMonths(date);
  // Not false: habits saved before archiving existed don't have the field.
  const habits = await Habit.find({
    userId: req.session.userId,
    archived: { $ne: true },
  }).sort(oldestFirst);
  const checkedOff = await checkOffDates(habits);

  res.json({
    by,
    habits: habits.map((habit) => {
      const dates = checkedOff.get(habit.id);
      const when = { date, added: today(timeZone, habit.createdAt) };
      return {
        ...habit.toJSON(),
        periods: periods.map((period) => tally(habit, dates, period, when)),
      };
    }),
  });
});

// The dates of each of the last weeks, oldest first, up to the week of date. A
// week starts on Sunday, like a row of the calendar.
function lastWeeks(date) {
  const thisWeek = addDays(date, -weekday(date));
  return Array.from({ length: PERIODS }, (_, i) => {
    const start = addDays(thisWeek, (i + 1 - PERIODS) * 7);
    return Array.from({ length: 7 }, (_, day) => addDays(start, day));
  });
}

// The dates of each of the last months, oldest first, up to the month of date.
function lastMonths(date) {
  const thisMonth = date.slice(0, 7);
  return Array.from({ length: PERIODS }, (_, i) =>
    datesIn(shiftMonth(thisMonth, i + 1 - PERIODS)),
  );
}

// How many days of a period the habit's calendar shows as done and as missed.
function tally(habit, checkedOff, period, when) {
  const statuses = period.map((day) => dayStatus(habit, checkedOff, day, when));
  const count = (status) => statuses.filter((s) => s === status).length;
  return { start: period[0], done: count("done"), missed: count("missed") };
}

export default router;
