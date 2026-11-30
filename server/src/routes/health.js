import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/", async (req, res) => {
  try {
    await mongoose.connection.db.admin().ping();
    res.json({ database: "connected" });
  } catch {
    res.status(503).json({ database: "disconnected" });
  }
});

export default router;
