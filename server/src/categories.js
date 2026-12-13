import Habit from "./models/Habit.js";

// The categories on a user's habits, each once, A to Z. Archived habits count,
// since they can be restored. except leaves out one habit.
export async function categoriesOf(userId, except = null) {
  const categories = await Habit.distinct("category", {
    userId,
    _id: { $ne: except },
    category: { $ne: null },
  });
  return categories.sort((a, b) => a.localeCompare(b, "en"));
}

// Capitals don't make a new category, so a habit takes the spelling the user's
// other habits already have: "health" joins "Health". When none of them has
// it, the habit keeps it as sent, which lets an edit change the capitals of a
// category only that habit has.
export async function spellCategory(category, userId, habitId) {
  if (category === null) return null;
  const others = await categoriesOf(userId, habitId);
  const sameLetters = (other) => other.toLowerCase() === category.toLowerCase();
  return others.find(sameLetters) ?? category;
}
