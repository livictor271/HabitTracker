import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { createApp } from "./app.js";

const { MONGODB_URI, SESSION_SECRET, PORT = 3000 } = process.env;
const ONE_DAY = 24 * 60 * 60;

if (!MONGODB_URI || !SESSION_SECRET) {
  console.error(
    "MONGODB_URI and SESSION_SECRET both have to be set in server/.env. See server/.env.example.",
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
    touchAfter: ONE_DAY,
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
});
