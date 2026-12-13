import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api.js";
import styles from "./Progress.module.css";

// The two views, under the by= each one puts in the address.
const VIEWS = {
  week: { button: "Week", last: "last week" },
  month: { button: "Month", last: "last month" },
};

export default function Progress() {
  const navigate = useNavigate();
  // In the address, so a reload or the back button keeps it.
  const [search, setSearch] = useSearchParams();
  const by = search.get("by") ?? "week";
  // null until a view has loaded.
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // False once the page or the view changes, so a late reply is dropped.
    let current = true;
    api("GET", `/api/progress?by=${encodeURIComponent(by)}`).then(
      (data) => {
        if (!current) return;
        setProgress(data);
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (err.status === 401) {
          navigate("/login");
          return;
        }
        setProgress(null);
        setError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [by, navigate]);

  // The view that's showing stays as it is, without a second entry for the
  // back button.
  function show(view) {
    if (view !== by) setSearch(view === "week" ? {} : { by: view });
  }

  return (
    <>
      <h1>Progress</h1>
      <div className={styles.views}>
        {Object.entries(VIEWS).map(([view, { button }]) => (
          <button
            key={view}
            className={styles.view}
            type="button"
            aria-pressed={view === by}
            onClick={() => show(view)}
          >
            {button}
          </button>
        ))}
      </div>
      {/* Read out when the view changes. */}
      <p className={styles.period} role="status">
        {progress && periodName(progress)}
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {progress &&
        (progress.habits.length === 0 ? (
          <p>
            No habits to show. <Link to="/habits/new">Add one</Link>
          </p>
        ) : (
          <>
            <ul className={styles.list}>
              {progress.habits.map((habit) => (
                <Row key={habit.id} habit={habit} />
              ))}
            </ul>
            {progress.habits.some((habit) => habit.slipping) && (
              <p className={styles.hint}>
                Slipping means lower than {VIEWS[progress.by].last}.
              </p>
            )}
          </>
        ))}
    </>
  );
}

// One habit, with the share of its due days that were checked off.
function Row({ habit }) {
  const { done, missed } = habit;
  // No share, and no bar, until a due day has counted.
  const percent =
    done + missed > 0 ? Math.round((done / (done + missed)) * 100) : null;

  return (
    <li className={styles.habit}>
      <div className={styles.line}>
        <p className={styles.name}>
          <Link
            to={`/habits/${habit.id}/calendar`}
            aria-label={`${habit.name} calendar`}
          >
            {habit.name}
          </Link>
        </p>
        <div className={styles.numbers}>
          {habit.slipping && <p className={styles.slipping}>Slipping</p>}
          <p>{numbers(habit, percent)}</p>
        </div>
      </div>
      {percent !== null && (
        <div className={styles.track} aria-hidden="true">
          <div className={styles.bar} style={{ width: `${percent}%` }} />
        </div>
      )}
    </li>
  );
}

// Like "3 of 4 days, 75%". With no due day counted yet, "Nothing yet" when one
// is still to come, or else "Not due".
function numbers({ done, missed, remaining }, percent) {
  if (percent === null) return remaining > 0 ? "Nothing yet" : "Not due";
  const due = done + missed;
  return `${done} of ${due} ${due === 1 ? "day" : "days"}, ${percent}%`;
}

// Like "Nov 29 – Dec 5" for a week, and "December 2026" for a month.
function periodName({ by, start, end }) {
  const first = new Date(`${start}T12:00`);
  if (by === "month") {
    return first.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    });
  }
  const format = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  });
  return format.formatRange(first, new Date(`${end}T12:00`));
}
