import mongoose from "mongoose";

const habitSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    days: { type: [Number], required: true },
  },
  {
    timestamps: true,
    toJSON: { transform: ({ id, name, days }) => ({ id, name, days }) },
  },
);

export default mongoose.model("Habit", habitSchema);
