import mongoose from "mongoose";

const checkInSchema = new mongoose.Schema(
  {
    habitId: { type: mongoose.ObjectId, required: true },
    // The user's calendar day, like "2026-11-30". Text, so it stays that day in
    // every time zone.
    date: { type: String, required: true },
  },
  { timestamps: true },
);

// One check-in per habit per day, however many times it's tapped.
checkInSchema.index({ habitId: 1, date: 1 }, { unique: true });

export default mongoose.model("CheckIn", checkInSchema);
