import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.js";
import Badges from "./Badges.jsx";
import { describeDays } from "./days.js";
import { useStillHere } from "./formHooks.js";
import styles from "./Habits.module.css";
import Sharing from "./Sharing.jsx";

export default function Habits() {
  const navigate = useNavigate();
  const stillHere = useStillHere();
  // null until the list has loaded.
  const [habits, setHabits] = useState(null);
  const [error, setError] = useState(null);
  // The habits being archived or restored, so a second click waits.
  const [busy, setBusy] = useState([]);
  // The habit that last moved between the lists.
  const [moved, setMoved] = useState(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    // False once the page is gone, so a late reply is dropped.
    let current = true;
    api("GET", "/api/habits").then(
      (data) => {
        if (current) setHabits(data.habits);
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
  }, [navigate]);

  async function setArchived(habit, archived) {
    if (busy.includes(habit.id)) return;
    setBusy((ids) => [...ids, habit.id]);
    setError(null);
    setStatus("");
    setMoved(null);
    try {
      const data = await api(
        archived ? "PUT" : "DELETE",
        `/api/habits/${habit.id}/archive`,
      );
      setHabits((list) =>
        list.map((other) => (other.id === habit.id ? data.habit : other)),
      );
      setMoved(habit.id);
      setStatus(`${archived ? "Archived" : "Restored"} ${habit.name}`);
    } catch (err) {
      if (err.status === 401) {
        if (stillHere.current) navigate("/login");
        return;
      }
      setError(err.message);
    }
    setBusy((ids) => ids.filter((id) => id !== habit.id));
  }

  const active = habits?.filter((habit) => !habit.archived) ?? [];
  const archived = habits?.filter((habit) => habit.archived) ?? [];
  const groups = byCategory(active);
  // Headings only once a habit has a category.
  const grouped = groups.some((group) => group.category !== null);

  function archiveButton(habit) {
    const label = habit.archived ? "Restore" : "Archive";
    return (
      <button
        className={styles.action}
        type="button"
        aria-label={`${label} ${habit.name}`}
        aria-disabled={busy.includes(habit.id)}
        // The clicked button is gone once its habit moves to the other list,
        // so the habit's button there takes the focus.
        autoFocus={moved === habit.id}
        onClick={() => setArchived(habit, !habit.archived)}
      >
        {label}
      </button>
    );
  }

  return (
    <>
      <h1>Habits</h1>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {habits && active.length === 0 && (
        <p>
          {archived.length > 0 ? "Every habit is archived." : "No habits yet."}{" "}
          <Link to="/habits/new">Add one</Link>
        </p>
      )}
      {/* A category is never blank, so "" can't clash with one. */}
      {groups.map((group) => (
        <Fragment key={group.category ?? ""}>
          {grouped && (
            <h2 className={styles.heading}>
              {group.category ?? "No category"}
            </h2>
          )}
          <ul className={styles.list}>
            {group.habits.map((habit) => (
              <li className={styles.habit} key={habit.id}>
                <Details habit={habit} />
                <div className={styles.actions}>
                  <Link
                    className={styles.action}
                    to={`/habits/${habit.id}/edit`}
                    aria-label={`Edit ${habit.name}`}
                  >
                    Edit
                  </Link>
                  {archiveButton(habit)}
                </div>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      {archived.length > 0 && (
        <>
          <h2 className={styles.heading}>Archived</h2>
          <p className={styles.hint}>
            Off your Today page. Their check-offs are kept.
          </p>
          <ul className={styles.list}>
            {archived.map((habit) => (
              <li className={styles.habit} key={habit.id}>
                <Details habit={habit} />
                {archiveButton(habit)}
              </li>
            ))}
          </ul>
        </>
      )}
      {/* Always on the page, so screen readers hear the text arrive. */}
      <p className={styles.status} role="status">
        {status}
      </p>
      {/* Nothing to share before the first habit. */}
      {habits?.length > 0 && <Sharing />}
    </>
  );
}

function Details({ habit }) {
  return (
    <div>
      <p className={styles.name}>
        {/* Archived habits too, since their past is kept. */}
        <Link
          to={`/habits/${habit.id}/calendar`}
          aria-label={`${habit.name} calendar`}
        >
          {habit.name}
        </Link>
      </p>
      <p className={styles.days}>{describeDays(habit.days)}</p>
      {/* Not for archived habits, which can't be checked off. */}
      {!habit.archived && (
        <p className={styles.streak}>Streak: {habit.streak}</p>
      )}
      {/* Nor for reminders, which wait until the habit is restored. */}
      {!habit.archived && habit.reminder && (
        <p className={styles.reminder}>
          Reminder: {formatTime(habit.reminder)}
        </p>
      )}
      {/* Archived habits aren't grouped, so this says where one goes back to. */}
      {habit.archived && habit.category && (
        <p className={styles.category}>Category: {habit.category}</p>
      )}
      {/* Archived habits too, since a badge stays once it's earned. */}
      <Badges badges={habit.badges} />
    </div>
  );
}

// A reminder like "07:30" the way the device writes times, like "7:30 AM". Made
// and written in UTC, so the device's time zone can't shift it. Any date works.
function formatTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(Date.UTC(2026, 0, 1, hours, minutes)).toLocaleTimeString(
    undefined,
    { hour: "numeric", minute: "2-digit", timeZone: "UTC" },
  );
}

// The habits by category, A to Z, then the ones without a category. Each group
// keeps the list's order, oldest first.
function byCategory(habits) {
  const categories = [...new Set(habits.map((habit) => habit.category))];
  return categories.sort(noCategoryLast).map((category) => ({
    category,
    habits: habits.filter((habit) => habit.category === category),
  }));
}

function noCategoryLast(a, b) {
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, "en");
}
