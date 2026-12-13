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

// The time zone itself when we know it, or UTC.
export function knownTimeZone(value) {
  return isTimeZone(value) ? value : "UTC";
}

// The date and the time of day it is in a time zone, like
// { date: "2026-11-30", time: "07:30" }. A zone we don't know counts as UTC.
export function clock(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: knownTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    // 00 to 23. Without it, midnight can come out as 24.
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

// The calendar day it is in a time zone, as YYYY-MM-DD. A zone we don't know
// counts as UTC.
export function today(timeZone, now = new Date()) {
  return clock(timeZone, now).date;
}

// 0 for a Sunday, the way a habit's days are numbered. Reads only the date, so
// the server's own time zone can't shift it.
export function weekday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// The date some days after one like 2026-11-30, or before it for a negative
// number. Works on the date alone too, so a day when the clocks change can't be
// skipped or counted twice.
export function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// True for a month like 2026-11. The year starts at 1000, because Date.UTC()
// reads 0 to 99 as 1900 to 1999.
export function isMonth(value) {
  return (
    typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)
  );
}

// Every date in a month like 2026-11, first to last.
export function datesIn(month) {
  const [year, number] = month.split("-").map(Number);
  // Day 0 of the next month is the last day of this one.
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from(
    { length },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  );
}

// The month some months away from one like 2026-11: 2026-12 for 1, 2026-10
// for -1.
export function shiftMonth(month, by) {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1 + by, 1));
  return first.toISOString().slice(0, 7);
}
