import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import { createApp } from "./app.js";

const { MONGODB_URI, SESSION_SECRET, PORT = 3000 } = process.env;

if (!MONGODB_URI || !SESSION_SECRET) {
  console.error(
    "MONGODB_URI and SESSION_SECRET are not set. Copy server/.env.example to server/.env.",
  );
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
} catch (err) {
  console.error(`Could not connect to MongoDB: ${err.message}`);
  console.error(
    "Check that the database is running and that MONGODB_URI in server/.env is right.",
  );
  process.exit(1);
}

const app = createApp({
  sessionSecret: SESSION_SECRET,
  sessionStore: MongoStore.create({ client: mongoose.connection.getClient() }),
});

// Express 5 hands a failed listen (port already in use) to this callback.
app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(`API running on http://localhost:${PORT}`);
});
