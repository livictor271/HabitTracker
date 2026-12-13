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
  },
  {
    timestamps: true,
    // Habits saved before categories existed don't have the field.
    toJSON: {
      transform: ({ id, name, days, category }) => ({
        id,
        name,
        days,
        category: category ?? null,
      }),
    },
  },
);

// The order every list of habits is in.
export const oldestFirst = { createdAt: 1, _id: 1 };

export default mongoose.model("Habit", habitSchema);
