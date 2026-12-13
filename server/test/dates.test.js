import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  clock,
  datesIn,
  isMonth,
  knownTimeZone,
  shiftMonth,
  today,
  weekday,
} from "../src/dates.js";

const newYork = "America/New_York";
const at = (time) => new Date(time);

test("the day depends on where the user is", () => {
  // 11:30 PM on Monday 30 November in New York.
  const now = at("2026-12-01T04:30:00Z");

  assert.equal(today(newYork, now), "2026-11-30");
  assert.equal(today("America/Los_Angeles", now), "2026-11-30");
  assert.equal(today("UTC", now), "2026-12-01");
  assert.equal(today("Asia/Tokyo", now), "2026-12-01");
});

test("a day starts at midnight in the user's time zone", () => {
  assert.equal(today(newYork, at("2026-12-01T04:59:59.999Z")), "2026-11-30");
  assert.equal(today(newYork, at("2026-12-01T05:00:00.000Z")), "2026-12-01");
  assert.equal(today(newYork, at("2026-12-01T05:30:00.000Z")), "2026-12-01");
});

test("the day the clocks go forward is an hour short", () => {
  // 8 March 2026 in New York starts at 05:00 UTC and ends at 04:00 UTC.
  assert.equal(today(newYork, at("2026-03-08T04:59:59Z")), "2026-03-07");
  assert.equal(today(newYork, at("2026-03-08T05:00:00Z")), "2026-03-08");
  assert.equal(today(newYork, at("2026-03-09T03:59:59Z")), "2026-03-08");
  assert.equal(today(newYork, at("2026-03-09T04:00:00Z")), "2026-03-09");
});

test("the day the clocks go back is an hour long", () => {
  // 1 November 2026 in New York starts at 04:00 UTC and ends at 05:00 UTC.
  assert.equal(today(newYork, at("2026-11-01T03:59:59Z")), "2026-10-31");
  assert.equal(today(newYork, at("2026-11-01T04:00:00Z")), "2026-11-01");
  assert.equal(today(newYork, at("2026-11-02T04:59:59Z")), "2026-11-01");
  assert.equal(today(newYork, at("2026-11-02T05:00:00Z")), "2026-11-02");
});

test("the two ends of the map can be two days apart", () => {
  const now = at("2026-11-30T10:30:00Z");

  assert.equal(today("Pacific/Kiritimati", now), "2026-12-01");
  assert.equal(today("Pacific/Pago_Pago", now), "2026-11-29");
});

const notZones = [
  ...[undefined, null, "", 42],
  ...["Mars/Olympus", "undefined", "+05:30", "-08:00"],
];
for (const zone of notZones) {
  test(`${JSON.stringify(zone)} as a time zone counts as UTC`, () => {
    // Early and late in the UTC day, when other zones are on another date.
    assert.equal(today(zone, at("2026-12-01T02:00:00Z")), "2026-12-01");
    assert.equal(today(zone, at("2026-12-01T20:00:00Z")), "2026-12-01");
  });
}

test("a time zone we don't know comes back as UTC", () => {
  assert.equal(knownTimeZone(newYork), newYork);
  for (const zone of notZones) assert.equal(knownTimeZone(zone), "UTC");
});

test("the time of day depends on where the user is too", () => {
  // 11:30 PM on Monday 30 November in New York.
  const now = at("2026-12-01T04:30:00Z");

  assert.deepEqual(clock(newYork, now), { date: "2026-11-30", time: "23:30" });
  assert.deepEqual(clock("America/Los_Angeles", now), {
    date: "2026-11-30",
    time: "20:30",
  });
  assert.deepEqual(clock("Asia/Kolkata", now), {
    date: "2026-12-01",
    time: "10:00",
  });
  assert.deepEqual(clock("Mars/Olympus", now), {
    date: "2026-12-01",
    time: "04:30",
  });
});

test("the time of day runs from 00:00 to 23:59, without the seconds", () => {
  assert.equal(clock(newYork, at("2026-12-01T05:00:00Z")).time, "00:00");
  assert.equal(clock(newYork, at("2026-12-01T12:29:59Z")).time, "07:29");
  assert.equal(clock(newYork, at("2026-12-01T12:30:00Z")).time, "07:30");
  assert.equal(clock(newYork, at("2026-12-02T04:59:59Z")).time, "23:59");
});

test("weekdays are numbered like a habit's days, 0 for Sunday", () => {
  assert.equal(weekday("2026-11-29"), 0);
  assert.equal(weekday("2026-11-30"), 1);
  assert.equal(weekday("2026-12-05"), 6);
  assert.equal(weekday("2028-02-29"), 2);
});

test("adding days goes across months, years and leap days", () => {
  assert.equal(addDays("2026-11-30", -1), "2026-11-29");
  assert.equal(addDays("2026-12-01", -1), "2026-11-30");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-11-29", -35), "2026-10-25");
  assert.equal(addDays("2026-11-30", 0), "2026-11-30");
});

test("a day is one day on the days the clocks change", () => {
  assert.equal(addDays("2026-03-09", -1), "2026-03-08");
  assert.equal(addDays("2026-03-08", -1), "2026-03-07");
  assert.equal(addDays("2026-03-07", 1), "2026-03-08");
  assert.equal(addDays("2026-11-02", -1), "2026-11-01");
  assert.equal(addDays("2026-11-01", -1), "2026-10-31");
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
});

test("a month is written like 2026-11", () => {
  for (const month of ["2026-11", "2026-01", "2026-12", "1999-07"]) {
    assert.equal(isMonth(month), true, month);
  }
  const notMonths = [
    ...["2026-13", "2026-00", "2026-1", "26-11", "2026-11-01", "november"],
    // Date.UTC() would read the year 50 as 1950.
    ...["0050-01", "", undefined, ["2026-11"], 202611],
  ];
  for (const value of notMonths) {
    assert.equal(isMonth(value), false, JSON.stringify(value));
  }
});

test("a month's dates run from the 1st to its last day", () => {
  const november = datesIn("2026-11");

  assert.equal(november.length, 30);
  assert.equal(november[0], "2026-11-01");
  assert.equal(november[29], "2026-11-30");
  assert.equal(datesIn("2026-12").at(-1), "2026-12-31");
  assert.equal(datesIn("2027-02").at(-1), "2027-02-28");
  assert.equal(datesIn("2028-02").at(-1), "2028-02-29");
});

test("months shift across the end of a year", () => {
  assert.equal(shiftMonth("2026-11", 1), "2026-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-03", -1), "2026-02");
});
