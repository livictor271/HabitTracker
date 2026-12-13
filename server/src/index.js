import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { sendEmail } from "./email.js";
import { startReminders } from "./reminders.js";

const {
  MONGODB_URI,
  SESSION_SECRET,
  BREVO_API_KEY,
  EMAIL_FROM,
  PORT = 3000,
} = process.env;
const ONE_HOUR = 60 * 60;

if (!MONGODB_URI || !SESSION_SECRET) {
  console.error(
    "MONGODB_URI and SESSION_SECRET both have to be set in server/.env. See server/.env.example.",
  );
  process.exit(1);
}
// Brevo turns down every email without a sender.
if (BREVO_API_KEY && !EMAIL_FROM) {
  console.error(
    "EMAIL_FROM has to be set along with BREVO_API_KEY. See server/.env.example.",
  );
  process.exit(1);
}

let sessionStore;
try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  // Indexes are built in the background and nobody hears if that fails. Without
  // the one on emails, two accounts could share an address.
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
  // touchAfter saves a write on every request.
  sessionStore = MongoStore.create({
    client: mongoose.connection.getClient(),
    touchAfter: ONE_HOUR,
  });
  await sessionStore.collectionP;
} catch (err) {
  console.error(`Could not set up MongoDB: ${err.message}`);
  console.error(
    "Check that it's running and that MONGODB_URI in server/.env is right.",
  );
  process.exit(1);
}

const app = createApp({ sessionSecret: SESSION_SECRET, sessionStore });

// Express 5 hands a failed listen (port already in use) to this callback.
app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(
    `API running on http://localhost:${PORT}, database ${mongoose.connection.name}`,
  );
  if (!BREVO_API_KEY) {
    console.log(
      "No BREVO_API_KEY, so reminder emails are printed here instead of sent.",
    );
  }
  startReminders(sendEmail);
});
