import mongoose from "mongoose";

const habitSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    days: { type: [Number], required: true },
    // Off the Today list, but kept with its check-offs.
    archived: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: { transform: ({ id, name, days }) => ({ id, name, days }) },
  },
);

// The order every list of habits is in.
export const oldestFirst = { createdAt: 1, _id: 1 };

export default mongoose.model("Habit", habitSchema);
