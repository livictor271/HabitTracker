// True for a name like America/New_York. Intl also takes offsets like +05:30,
// which would let a request pick a day that no real place is on.
function isTimeZone(value) {
  if (typeof value !== "string" || !/^[a-z]/i.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// The calendar day it is in a time zone, as YYYY-MM-DD. A zone we don't know
// counts as UTC.
export function today(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: isTimeZone(timeZone) ? timeZone : "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// 0 for a Sunday, the way a habit's days are numbered. Reads only the date, so
// the server's own time zone can't shift it.
export function weekday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// The date before, as YYYY-MM-DD. Works on the date alone too, so a day when
// the clocks change can't be skipped or counted twice.
export function dayBefore(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
