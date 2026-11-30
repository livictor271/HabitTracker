import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: { type: String, required: true },
  },
  {
    timestamps: true,
    // What the API sends. Listing the fields keeps the hash out of every reply.
    toJSON: { transform: (user) => ({ id: user.id, email: user.email }) },
  },
);

export default mongoose.model("User", userSchema);
