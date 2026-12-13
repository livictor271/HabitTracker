import mongoose from "mongoose";

// A link from the forgot password page, for choosing a new password. It's
// deleted once it's used.
const passwordResetSchema = new mongoose.Schema({
  userId: { type: mongoose.ObjectId, required: true, index: true },
  // A hash of the token at the end of the link. With only that stored, someone
  // who can read the database still can't use the links.
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

// MongoDB deletes a link once it has expired. It only looks once a minute, so
// the routes check expiresAt too.
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("PasswordReset", passwordResetSchema);
