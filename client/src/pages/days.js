// In the API's order, so a day's index is its number. 0 is Sunday.
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Like "Mon, Wed", or "Every day".
export function describeDays(days) {
  if (days.length === DAYS.length) return "Every day";
  return days.map((day) => DAYS[day]).join(", ");
}
