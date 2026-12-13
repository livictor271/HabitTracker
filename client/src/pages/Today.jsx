import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.js";
import { useStillHere } from "./formHooks.js";
import styles from "./Today.module.css";

export default function Today() {
  const navigate = useNavigate();
  const stillHere = useStillHere();
  // null until the list has loaded.
  const [today, setToday] = useState(null);
  const [error, setError] = useState(null);
  // The habits being checked off or undone, so a second tap waits.
  const [busy, setBusy] = useState([]);
  // Read out after each tap.
  const [status, setStatus] = useState("");
  // The badge the last tap earned and the day it was for, like
  // { id: "h1", size: 7, date: "2026-12-13" }.
  const [badge, setBadge] = useState(null);
  // Counts loads and taps, so a list asked for before a tap can't undo it.
  const latest = useRef(0);

  // A notice, if given, shows once the list is back.
  const load = useCallback(
    async (notice = null) => {
      latest.current += 1;
      const asked = latest.current;
      try {
        const data = await api("GET", "/api/today");
        if (asked !== latest.current || !stillHere.current) return;
        setToday(data);
        setError(notice);
        // The message goes once its check-off is undone somewhere else, or
        // the day changes.
        setBadge((shown) =>
          shown?.date === data.date &&
          data.habits.some((habit) => habit.id === shown.id && habit.done)
            ? shown
            : null,
        );
      } catch (err) {
        if (!stillHere.current) return;
        if (err.status === 401) navigate("/login");
        else setError(err.message);
      }
    },
    [navigate, stillHere],
  );

  useEffect(() => {
    load();
    // The day may have changed while the page was out of sight, like
    // overnight.
    function comeBack() {
      if (document.visibilityState === "visible") load();
    }
    document.addEventListener("visibilitychange", comeBack);
    window.addEventListener("focus", comeBack);
    return () => {
      document.removeEventListener("visibilitychange", comeBack);
      window.removeEventListener("focus", comeBack);
    };
  }, [load]);

  // Checks the habit off, or takes the check-off back if it's done.
  async function toggle(habit) {
    if (busy.includes(habit.id)) return;
    setBusy((ids) => [...ids, habit.id]);
    setError(null);
    setStatus("");
    setBadge(null);
    latest.current += 1;
    try {
      // The date the list is for, so a tap meant for yesterday can't count
      // for today.
      const data = await api(
        habit.done ? "DELETE" : "PUT",
        `/api/habits/${habit.id}/checkins/${today.date}`,
      );
      setToday((shown) => ({
        ...shown,
        habits: shown.habits.map((other) =>
          other.id === habit.id ? data.habit : other,
        ),
      }));
      const { done, streak, earned } = data.habit;
      const action = done ? "Checked off" : "Unchecked";
      let said = `${action} ${habit.name}. Streak: ${streak}`;
      if (earned) {
        setBadge({ id: habit.id, size: earned, date: today.date });
        said += `. ${habit.name} reached a ${earned} day streak`;
      }
      setStatus(said);
    } catch (err) {
      if (!stillHere.current) return;
      if (err.status === 401) {
        navigate("/login");
        return;
      }
      // The day changed, or the habit was edited or archived somewhere else.
      if (err.status === 409) {
        load("This list was out of date, so it's been loaded again.");
      } else {
        setError(err.message);
      }
    }
    setBusy((ids) => ids.filter((id) => id !== habit.id));
  }

  if (!today) {
    return (
      <>
        <h1 className={styles.title}>Today</h1>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <h1 className={styles.title}>Today</h1>
      <p className={styles.date}>
        {new Date(`${today.date}T12:00`).toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {today.habits.length === 0 ? (
        <p className={styles.empty}>
          Nothing is due today. <Link to="/habits/new">Add a habit</Link>
        </p>
      ) : (
        <ul className={styles.list}>
          {today.habits.map((habit) => (
            <li key={habit.id}>
              <button
                className={styles.habit}
                type="button"
                aria-pressed={habit.done}
                aria-disabled={busy.includes(habit.id)}
                onClick={() => toggle(habit)}
              >
                <span className={styles.check} aria-hidden="true">
                  {habit.done && (
                    <svg viewBox="0 0 16 16">
                      <path d="M3 8.5l3 3 7-7" />
                    </svg>
                  )}
                </span>
                <span className={styles.name}>{habit.name}</span>{" "}
                <span className={styles.streak}>Streak: {habit.streak}</span>
              </button>
              {badge?.id === habit.id && (
                <p className={styles.badge}>
                  {habit.name} reached a {badge.size} day streak
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Always on the page, so screen readers hear each tap's result. */}
      <p className={styles.hidden} role="status">
        {status}
      </p>
    </>
  );
}
