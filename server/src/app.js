import path from "node:path";
import express from "express";
import session from "express-session";
import { sendEmail } from "./email.js";
import { errorHandler, notFound } from "./errors.js";
import auth from "./routes/auth.js";
import categories from "./routes/categories.js";
import habits from "./routes/habits.js";
import health from "./routes/health.js";
import progress from "./routes/progress.js";
import share from "./routes/share.js";
import shared from "./routes/shared.js";
import today from "./routes/today.js";
import { requireLogin, SESSION_COOKIE } from "./session.js";

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
const clientBuild = path.join(import.meta.dirname, "../../client/dist");

// The tests pass their own send, which keeps the emails instead of sending
// them.
export function createApp({
  sessionSecret,
  sessionStore,
  sendEmail: send = sendEmail,
}) {
  const app = express();
  // For the routes that send email, as req.app.locals.sendEmail.
  app.locals.sendEmail = send;

  // Hosts put one proxy in front of the app. Without this, "auto" below can't
  // tell that the visitor is on HTTPS.
  app.set("trust proxy", 1);

  // Replies are personal and change often, so browsers shouldn't keep them.
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Before the session, so it still answers when the database doesn't.
  app.use("/api/health", health);

  app.use(
    "/api",
    // A tiny compressed body can take megabytes to unpack, and we never send one.
    express.json({ inflate: false }),
    session({
      name: SESSION_COOKIE,
      secret: sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      // Every visit starts the 30 days over.
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: "auto",
        maxAge: THIRTY_DAYS,
      },
    }),
  );

  app.use("/api", auth);
  // Open to anyone with a link, logged in or not.
  app.use("/api/shared", shared);
  app.use(
    [
      "/api/habits",
      "/api/today",
      "/api/progress",
      "/api/categories",
      "/api/share",
    ],
    requireLogin,
  );
  // New routes go here, below the log in check and above the 404.
  app.use("/api/habits", habits);
  app.use("/api/today", today);
  app.use("/api/progress", progress);
  app.use("/api/categories", categories);
  app.use("/api/share", share);
  app.use("/api", notFound);

  // In development Vite serves the pages.
  if (process.env.NODE_ENV === "production") {
    app.use(express.static(clientBuild));
    app.get("/{*path}", (req, res) => {
      res.sendFile("index.html", { root: clientBuild });
    });
  }

  app.use(errorHandler);

  return app;
}
