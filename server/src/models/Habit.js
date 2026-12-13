import mongoose from "mongoose";

const habitSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    days: { type: [Number], required: true },
    // Optional, null when the habit has none. The Habits page lists habits
    // with the same category together.
    category: String,
    // Off the Today list, but kept with its check-offs.
    archived: { type: Boolean, default: false },
    // The days the habit had before each edit that changed them, oldest first.
    // Each set was in use for the dates before its until, so a streak judges a
    // past day by the days the habit had then.
    pastDays: [
      new mongoose.Schema({ days: [Number], until: String }, { _id: false }),
    ],
    // A time like "07:30". On the days the habit is due, the user gets an email
    // then if it isn't checked off yet. Null when it has none.
    reminder: String,
    // The time zone the reminder goes by: the one of the device that set it.
    reminderTimeZone: String,
    // When the reminder was set. One set after its time on a day starts the
    // next day.
    reminderSetAt: Date,
    // The last date a reminder went out, in the reminder's time zone.
    remindedOn: String,
  },
  {
    timestamps: true,
    // Habits saved before categories and reminders existed don't have the
    // fields.
    toJSON: {
      transform: ({ id, name, days, category, reminder }) => ({
        id,
        name,
        days,
        category: category ?? null,
        reminder: reminder ?? null,
      }),
    },
  },
);

// The order every list of habits is in.
export const oldestFirst = { createdAt: 1, _id: 1 };

export default mongoose.model("Habit", habitSchema);
