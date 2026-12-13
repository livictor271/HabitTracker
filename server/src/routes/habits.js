import { Router } from "express";
import mongoose from "mongoose";
import { spellCategory } from "../categories.js";
import {
  isMonth,
  knownTimeZone,
  shiftMonth,
  today,
  weekday,
} from "../dates.js";
import CheckIn from "../models/CheckIn.js";
import Habit, { oldestFirst } from "../models/Habit.js";
import {
  badgeEarned,
  badgesOf,
  checkOffDates,
  countStreak,
  monthOf,
  streakOf,
} from "../streaks.js";

const MAX_NAME_LENGTH = 60;
const MAX_CATEGORY_LENGTH = 30;
const DUPLICATE_KEY = 11000;
const NOT_YOURS = { error: "That habit isn't on your account." };

const router = Router();

router.get("/", async (req, res) => {
  const { userId } = req.session;
  const date = today(req.get("Time-Zone"));
  const habits = await Habit.find({ userId }).sort(oldestFirst);
  const checkedOff = await checkOffDates(habits);

  res.json({
    habits: habits.map((habit) =>
      listed(habit, checkedOff.get(habit.id), date),
    ),
  });
});

router.post("/", async (req, res) => {
  const { fields, name, days, category, reminder } = readHabit(req.body);
  if (fields) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  const { userId } = req.session;
  const habit = await Habit.create({
    userId,
    name,
    days,
    category: await spellCategory(category, userId),
    ...reminderFields(reminder, req.get("Time-Zone")),
  });
  res.status(201).json({ habit });
});

router.put("/:id", async (req, res) => {
  const { fields, name, days, category, reminder } = readHabit(req.body);
  if (fields) {
    return res.status(400).json({ error: "Some fields need fixing.", fields });
  }

  const habit = await Habit.findOne(ownHabit(req));
  if (!habit) return res.status(404).json(NOT_YOURS);

  // The new days count from today. The dates before it keep the old ones, so
  // the edit can't change what was missed or done there.
  const date = today(req.get("Time-Zone"));
  const update = {
    $set: {
      name,
      days,
      category: await spellCategory(category, req.session.userId, habit._id),
      ...reminderFields(reminder, req.get("Time-Zone"), habit),
    },
  };
  if (keepsOldDays(habit, days, date)) {
    update.$push = { pastDays: { days: habit.days, until: date } };
  }
  // An update, not save(). Mongoose refuses the second of two saves that
  // overlap, which a double click or a second tab can cause.
  const saved = await Habit.findOneAndUpdate(ownHabit(req), update, {
    returnDocument: "after",
  });
  if (!saved) return res.status(404).json(NOT_YOURS);
  res.json({ habit: saved });
});

router.put("/:id/archive", setArchived(true));
router.delete("/:id/archive", setArchived(false));

// Both send back the new streak, so the page can show it without loading the
// list again. Checking off also says which badge it earned, if any.
router.put("/:id/checkins/:date", onTodayList, async (req, res) => {
  const { habit } = res.locals;
  const { date } = req.params;
  let added = true;
  try {
    await CheckIn.create({ habitId: habit._id, date });
  } catch (err) {
    // Already checked off, by a double tap or in another tab.
    if (err.code !== DUPLICATE_KEY) throw err;
    added = false;
  }
  const checkedOff = (await checkOffDates([habit])).get(habit.id);
  res.json({
    habit: {
      ...habit.toJSON(),
      done: true,
      streak: countStreak(habit, checkedOff, date),
      // The tap that checked it off earned the badge, not a second one.
      earned: added ? badgeEarned(habit, checkedOff, date) : null,
    },
  });
});

router.delete("/:id/checkins/:date", onTodayList, async (req, res) => {
  const { habit } = res.locals;
  const { date } = req.params;
  await CheckIn.deleteOne({ habitId: habit._id, date });
  const streak = await streakOf(habit, date);
  res.json({ habit: { ...habit.toJSON(), done: false, streak } });
});

// One month of the habit, day by day. Without a month, it's this one.
router.get("/:id/calendar", async (req, res) => {
  const timeZone = req.get("Time-Zone");
  const date = today(timeZone);
  const thisMonth = date.slice(0, 7);
  const { month = thisMonth } = req.query;
  if (!isMonth(month)) {
    return res.status(400).json({ error: "A month looks like 2026-11." });
  }

  const habit = await Habit.findOne(ownHabit(req));
  if (!habit) return res.status(404).json(NOT_YOURS);
  const checkedOff = (await checkOffDates([habit])).get(habit.id);
  // The day it was added, where the user is.
  const added = today(timeZone, habit.createdAt);

  res.json({
    habit: listed(habit, checkedOff, date),
    month,
    today: date,
    // Nothing to show before the month the habit was added, or after this one.
    previous: month > added.slice(0, 7) ? shiftMonth(month, -1) : null,
    next: month < thisMonth ? shiftMonth(month, 1) : null,
    days: monthOf(habit, checkedOff, month, { date, added }),
  });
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
    const checkedOff = (await checkOffDates([habit])).get(habit.id);
    res.json({ habit: listed(habit, checkedOff, today(req.get("Time-Zone"))) });
  };
}

// A habit as the habit list shows it: whether it's archived, its streak and
// its badges.
function listed(habit, checkedOff, date) {
  return {
    ...habit.toJSON(),
    archived: habit.archived,
    streak: countStreak(habit, checkedOff, date),
    badges: badgesOf(habit, checkedOff, date),
  };
}

// Whether an edit has to keep the habit's old days for the dates before today:
// only when the days change, and only the first time they change in a day,
// because after that the days from before today are kept already. Edits that
// overlap can keep them twice, which changes nothing.
function keepsOldDays(habit, days, date) {
  const sameDays = habit.days.join() === days.join();
  const lastChange = habit.pastDays.at(-1);
  return !sameDays && !(lastChange && lastChange.until >= date);
}

// Matches the habit in the URL, and only if it belongs to whoever is logged in.
// An id that can't be one matches nothing.
function ownHabit(req) {
  const { id } = req.params;
  const _id = mongoose.isObjectIdOrHexString(id) ? id : null;
  return { _id, userId: req.session.userId };
}

// What to save for a habit's reminder. It goes by the time zone of the device
// that set it. Saving the same time from the same zone keeps when it was set,
// so an edit to the name doesn't change which days it starts on.
function reminderFields(reminder, timeZone, habit = null) {
  if (reminder === null) {
    return { reminder: null, reminderTimeZone: null, reminderSetAt: null };
  }
  const zone = knownTimeZone(timeZone);
  const unchanged =
    habit?.reminder === reminder && habit.reminderTimeZone === zone;
  return {
    reminder,
    reminderTimeZone: zone,
    reminderSetAt: unchanged ? habit.reminderSetAt : new Date(),
  };
}

// The name, days, category and reminder in a request body, for adding a habit
// and for editing one. When they can't be used, the messages come back
// instead, by field.
function readHabit(body) {
  const { name, days, category = null, reminder = null } = body ?? {};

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
  if (category !== null && typeof category !== "string") {
    fields.category = "A category is text.";
  } else if (category?.trim().length > MAX_CATEGORY_LENGTH) {
    fields.category = `Use at most ${MAX_CATEGORY_LENGTH} characters.`;
  }
  if (reminder !== null && reminder !== "" && !isTime(reminder)) {
    fields.reminder = "A reminder time looks like 07:30.";
  }
  if (Object.keys(fields).length > 0) return { fields };

  return {
    name,
    days: [...new Set(days)].sort(),
    // Left out, null and blank all mean no category.
    category: category?.trim() || null,
    // The same for the reminder.
    reminder: reminder || null,
  };
}

function isDay(value) {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

// A time of day like 07:30, the way a time input sends it.
function isTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export default router;
