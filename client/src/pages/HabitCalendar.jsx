import { useEffect, useId, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../api.js";
import Badges from "./Badges.jsx";
import { describeDays } from "./days.js";
import styles from "./HabitCalendar.module.css";
import { CalendarKey, MonthCalendar } from "./MonthCalendar.jsx";

export default function HabitCalendar() {
  const { id } = useParams();
  const navigate = useNavigate();
  // The month is in the address, so a reload or the back button keeps it.
  const [search, setSearch] = useSearchParams();
  const month = search.get("month");
  // null until the first month has loaded.
  const [calendar, setCalendar] = useState(null);
  const [error, setError] = useState(null);
  const headingId = useId();

  useEffect(() => {
    // False once the page or the month changes, so a late reply is dropped.
    let current = true;
    const query = month ? `?month=${encodeURIComponent(month)}` : "";
    api("GET", `/api/habits/${id}/calendar${query}`).then(
      (data) => {
        if (!current) return;
        setCalendar(data);
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (err.status === 401) navigate("/login");
        else setError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [id, month, navigate]);

  if (!calendar) {
    return (
      error && (
        <>
          <h1>Calendar</h1>
          <p className={styles.error} role="alert">
            {error}
          </p>
        </>
      )
    );
  }

  const { habit, days, previous, next } = calendar;
  const monthName = new Date(`${calendar.month}-01T12:00`).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" },
  );
  const count = (status) => days.filter((day) => day.status === status).length;

  // A button with no month that way stays where it is, focus and all.
  function show(other) {
    if (other) setSearch({ month: other });
  }

  return (
    <>
      <h1 className={styles.title}>{habit.name}</h1>
      <p className={styles.about}>{describeDays(habit.days)}</p>
      <p className={styles.about}>
        {habit.archived ? "Archived" : `Streak: ${habit.streak}`}
      </p>
      <Badges badges={habit.badges} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.bar}>
        <h2 className={styles.month} id={headingId}>
          {monthName}
        </h2>
        <button
          className={styles.button}
          type="button"
          aria-label="Previous month"
          aria-disabled={!previous}
          onClick={() => show(previous)}
        >
          Previous
        </button>
        <button
          className={styles.button}
          type="button"
          aria-label="Next month"
          aria-disabled={!next}
          onClick={() => show(next)}
        >
          Next
        </button>
      </div>
      <MonthCalendar
        days={days}
        today={calendar.today}
        labelledBy={headingId}
      />
      {/* Read out when the month changes, with its name first. */}
      <p className={styles.summary} role="status">
        <span className={styles.hidden}>{monthName}: </span>
        {count("done")} done, {count("missed")} missed
      </p>
      <CalendarKey />
    </>
  );
}
