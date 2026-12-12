import { dayBefore, weekday } from "./dates.js";
import CheckIn from "./models/CheckIn.js";

// The dates each habit was checked off, as a Set under the habit's id.
export async function checkOffDates(habits) {
  const dates = new Map(habits.map((habit) => [habit.id, new Set()]));
  const checkIns = await CheckIn.find({
    habitId: { $in: habits.map((habit) => habit._id) },
  })
    .select("habitId date")
    .lean();
  for (const { habitId, date } of checkIns) {
    dates.get(String(habitId)).add(date);
  }
  return dates;
}

// How many times in a row the habit was checked off on the days it was due,
// counting back from date, which is today. Days it isn't due are skipped. Today
// counts once it's checked off, but it can't end the streak before it's over.
export function countStreak(habit, checkedOff, date) {
  if (checkedOff.size === 0) return 0;
  // Nothing before the first check-off can add to the count.
  const first = [...checkedOff].sort()[0];

  let streak = 0;
  for (let day = date; day >= first; day = dayBefore(day)) {
    if (!daysOn(habit, day).includes(weekday(day))) continue;
    if (checkedOff.has(day)) streak += 1;
    else if (day !== date) break;
  }
  return streak;
}

// One habit's streak, for the routes that send back a single habit.
export async function streakOf(habit, date) {
  const checkedOff = await checkOffDates([habit]);
  return countStreak(habit, checkedOff.get(habit.id), date);
}

// The habit's days as they were on a date. An edit changes them from the day
// it's made, so an earlier date goes by the days the habit had then.
function daysOn(habit, date) {
  const before = habit.pastDays.find((past) => date < past.until);
  return before ? before.days : habit.days;
}
