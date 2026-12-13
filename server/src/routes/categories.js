import { Router } from "express";
import { categoriesOf } from "../categories.js";

const router = Router();

// For the suggestions under the Category box. A category is gone once no habit
// has it.
router.get("/", async (req, res) => {
  res.json({ categories: await categoriesOf(req.session.userId) });
});

export default router;
