import { useEffect, useId, useState } from "react";
import { useParams } from "react-router";
import { api } from "../api.js";
import { describeDays } from "./days.js";
import { CalendarKey, MonthCalendar } from "./MonthCalendar.jsx";
import styles from "./SharedHabits.module.css";

// The page a shared link opens. It works without logging in, and there's
// nothing on it to change.
export default function SharedHabits() {
  const { token } = useParams();
  // null until the habits have loaded.
  const [shared, setShared] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // False once the page or the link changes, so a late reply is dropped.
    let current = true;
    api("GET", `/api/shared/${encodeURIComponent(token)}`).then(
      (data) => {
        if (current) setShared(data);
      },
      (err) => {
        if (current) setError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [token]);

  if (!shared) {
    return (
      error && (
        <>
          <h1>Shared habits</h1>
          <p className={styles.error} role="alert">
            {error}
          </p>
        </>
      )
    );
  }

  const monthName = new Date(`${shared.month}-01T12:00`).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" },
  );

  return (
    <>
      <h1 className={styles.title}>Shared habits</h1>
      <p className={styles.about}>{monthName}</p>
      {shared.habits.length === 0 ? (
        <p>No habits to show yet.</p>
      ) : (
        <>
          {shared.habits.map((habit, i) => (
            // Nothing on the page reorders the list, so its order is a key.
            <SharedHabit key={i} habit={habit} today={shared.today} />
          ))}
          <CalendarKey />
        </>
      )}
    </>
  );
}

function SharedHabit({ habit, today }) {
  const headingId = useId();
  return (
    <section className={styles.habit}>
      <h2 className={styles.name} id={headingId}>
        {habit.name}
      </h2>
      <p className={styles.about}>{describeDays(habit.days)}</p>
      <p className={styles.about}>Streak: {habit.streak}</p>
      <MonthCalendar
        days={habit.calendar}
        today={today}
        labelledBy={headingId}
      />
    </section>
  );
}
