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
    // Goes up by one each time the password is reset. A session keeps the
    // number it started with, so one from before a reset no longer counts as
    // logged in.
    passwordVersion: { type: Number, default: 0 },
    // In the link to the user's habits while they're shared. Gone, not null,
    // when they aren't: the index only skips users without one.
    shareToken: { type: String, unique: true, sparse: true },
  },
  {
    timestamps: true,
    // What the API sends. Listing the fields keeps the hash out of every reply.
    toJSON: { transform: (user) => ({ id: user.id, email: user.email }) },
  },
);

export default mongoose.model("User", userSchema);
