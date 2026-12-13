import { clock } from "./dates.js";
import CheckIn from "./models/CheckIn.js";
import Habit from "./models/Habit.js";
import User from "./models/User.js";
import { isDue } from "./streaks.js";

const ONE_MINUTE = 60 * 1000;

// Looks for reminders to send right away, then every minute, so each one goes
// out within a minute of its time. send is sendEmail from email.js. Returns
// the timer.
export function startReminders(send, every = ONE_MINUTE) {
  // One look at a time, so a slow one doesn't pile up the next ones.
  let looking = false;

  async function look() {
    if (looking) return;
    looking = true;
    try {
      await sendReminders(send);
    } catch (err) {
      // The next look tries again.
      console.error(`Could not look for reminders to send: ${err.message}`);
    } finally {
      looking = false;
    }
  }

  look();
  return setInterval(look, every);
}

// Emails the owner of each habit whose reminder time has come today, on a day
// it's due, while it isn't checked off. At most once a day for each habit.
export async function sendReminders(send, now = new Date()) {
  const habits = await Habit.find({
    reminder: { $ne: null },
    // Not false: habits saved before archiving existed don't have the field.
    archived: { $ne: true },
  });

  for (const habit of habits) {
    // Today and the time of day where the reminder was set.
    const { date, time } = clock(habit.reminderTimeZone, now);
    if (!isTimeFor(habit, date, time) || !isDue(habit, date)) continue;
    if (await CheckIn.exists({ habitId: habit._id, date })) continue;
    const user = await User.findById(habit.userId);
    if (!user) continue;

    // Taken before it's sent, so a look running at the same time can't send
    // it too, and only while the habit still has that reminder.
    const before = habit.remindedOn ?? null;
    const taken = await Habit.updateOne(
      {
        _id: habit._id,
        remindedOn: before,
        reminder: habit.reminder,
        archived: { $ne: true },
      },
      { remindedOn: date },
    );
    if (taken.modifiedCount === 0) continue;

    try {
      await send(reminderEmail(habit, user.email));
    } catch (err) {
      // Given back, so the next look tries again.
      await Habit.updateOne(
        { _id: habit._id, remindedOn: date },
        { remindedOn: before },
      );
      console.error(
        `Could not send the reminder for habit ${habit.id}: ${err.message}`,
      );
    }
  }
}

// Whether today's reminder should go out now: its time has come, it hasn't
// gone out yet, and it was set before that time. One set later starts the
// next day, so saving a time that has already passed doesn't send an email
// straight away.
function isTimeFor(habit, date, time) {
  if (time < habit.reminder || habit.remindedOn === date) return false;
  if (!habit.reminderSetAt) return true;
  const set = clock(habit.reminderTimeZone, habit.reminderSetAt);
  return set.date < date || (set.date === date && set.time < habit.reminder);
}

// The email names the habit and links to the Today page, and to the habit's
// edit page to turn the reminder off.
function reminderEmail(habit, to) {
  const todayPage = `${appUrl()}/`;
  const editPage = `${appUrl()}/habits/${habit.id}/edit`;
  const name = escapeHtml(habit.name);
  return {
    to,
    subject: `Reminder: ${habit.name}`,
    text: [
      `${habit.name} is due today and isn't checked off yet.`,
      `Check it off on your Today page: ${todayPage}`,
      `To stop these emails, clear the reminder on the habit's edit page: ${editPage}`,
    ].join("\n\n"),
    html: [
      `<p>${name} is due today and isn't checked off yet.</p>`,
      `<p><a href="${todayPage}">Check it off on your Today page</a></p>`,
      `<p>To stop these emails, clear the reminder on <a href="${editPage}">the habit's edit page</a>.</p>`,
    ].join("\n"),
  };
}

// Where the app is, for the links: APP_URL if it's set, the address Render
// gives the service, or the dev server on a laptop.
function appUrl() {
  const { APP_URL, RENDER_EXTERNAL_URL } = process.env;
  const url = APP_URL || RENDER_EXTERNAL_URL || "http://localhost:5173";
  return url.replace(/\/$/, "");
}

// A habit's name is the user's own text, so it can't be allowed to add HTML
// to the email.
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
