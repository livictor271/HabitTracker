import { Router } from "express";
import { addDays, datesIn, shiftMonth, today, weekday } from "../dates.js";
import Habit, { oldestFirst } from "../models/Habit.js";
import { checkOffDates, dayStatus, isDue } from "../streaks.js";

const router = Router();

// How each habit is going this week or this month, and whether it's slipping.
router.get("/", async (req, res) => {
  const { by = "week" } = req.query;
  if (by !== "week" && by !== "month") {
    return res.status(400).json({ error: "Pick week or month." });
  }

  const timeZone = req.get("Time-Zone");
  const date = today(timeZone);
  const [last, current] = by === "week" ? weeks(date) : months(date);
  // Not false: habits saved before archiving existed don't have the field.
  const habits = await Habit.find({
    userId: req.session.userId,
    archived: { $ne: true },
  }).sort(oldestFirst);
  const checkedOff = await checkOffDates(habits);

  res.json({
    by,
    start: current[0],
    end: current.at(-1),
    habits: habits.map((habit) => {
      const when = { date, added: today(timeZone, habit.createdAt) };
      const count = (dates) =>
        tally(habit, checkedOff.get(habit.id), dates, when);
      const progress = count(current);
      return {
        ...habit.toJSON(),
        ...progress,
        slipping: isLower(progress, count(last)),
      };
    }),
  });
});

// The dates of last week and of this week, the one date is in. A week starts on
// Sunday, like a row of the calendar.
function weeks(date) {
  const sunday = addDays(date, -weekday(date));
  const week = (start) =>
    Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return [week(addDays(sunday, -7)), week(sunday)];
}

// The dates of last month and of this month, the one date is in.
function months(date) {
  const month = date.slice(0, 7);
  return [datesIn(shiftMonth(month, -1)), datesIn(month)];
}

// How many of the dates the habit's calendar shows as done and as missed, and
// how many due days are still to come, today included until it's checked off.
function tally(habit, checkedOff, dates, when) {
  const statuses = dates.map((day) => dayStatus(habit, checkedOff, day, when));
  const count = (status) => statuses.filter((s) => s === status).length;
  const later = dates.filter((day) => day > when.date && isDue(habit, day));
  return {
    done: count("done"),
    missed: count("missed"),
    remaining: count("due") + later.length,
  };
}

// Whether a smaller share of the due days was checked off now than in the week
// or month before. A habit with nothing counted in either has nothing to
// compare, so it isn't slipping.
function isLower(now, before) {
  const counted = ({ done, missed }) => done + missed;
  if (counted(now) === 0 || counted(before) === 0) return false;
  return now.done / counted(now) < before.done / counted(before);
}

export default router;
