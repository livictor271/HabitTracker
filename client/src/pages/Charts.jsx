import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../api.js";
import styles from "./Charts.module.css";
import { describeDays } from "./days.js";

// The two ways to show the charts, and the by= each one puts in the address.
const VIEWS = [
  { by: "week", name: "Weekly", to: "/charts" },
  { by: "month", name: "Monthly", to: "/charts?by=month" },
];

export default function Charts() {
  const navigate = useNavigate();
  // In the address, so a reload or the back button keeps it.
  const [search] = useSearchParams();
  const by = search.get("by");
  // null until the charts have loaded.
  const [charts, setCharts] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // False once the page or the view changes, so a late reply is dropped.
    let current = true;
    const query = by ? `?by=${encodeURIComponent(by)}` : "";
    api("GET", `/api/charts${query}`).then(
      (data) => {
        if (!current) return;
        setCharts(data);
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (err.status === 401) {
          navigate("/login");
          return;
        }
        setCharts(null);
        setError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [by, navigate]);

  const view = VIEWS.find((option) => option.by === (by ?? "week"));

  return (
    <>
      <h1>Charts</h1>
      <p className={styles.views}>
        {VIEWS.map((option) => (
          <Link
            key={option.by}
            to={option.to}
            aria-current={option === view ? "true" : undefined}
          >
            {option.name}
          </Link>
        ))}
      </p>
      {/* Read out when the view changes. */}
      <p className={styles.hint} role="status">
        {view &&
          `The share of each habit's due days you checked off, by ${view.by}.`}
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {charts &&
        (charts.habits.length === 0 ? (
          <p>
            No habits to chart yet. <Link to="/habits/new">Add one</Link>
          </p>
        ) : (
          <ul className={styles.list}>
            {charts.habits.map((habit) => (
              <li className={styles.habit} key={habit.id}>
                <h2 className={styles.name}>
                  <Link to={`/habits/${habit.id}/calendar`}>{habit.name}</Link>
                </h2>
                <p className={styles.days}>{describeDays(habit.days)}</p>
                <ol className={styles.chart}>
                  {habit.periods.map((period) => (
                    <Bar key={period.start} period={period} by={charts.by} />
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}

// One week or month, with the share of its due days that were checked off.
function Bar({ period, by }) {
  const { start, done, missed } = period;
  const due = done + missed;
  // No share when nothing was due, like a week before the habit was added.
  const percent = due > 0 ? Math.round((done / due) * 100) : null;
  const date = new Date(`${start}T12:00`);
  const label = date.toLocaleDateString(
    undefined,
    by === "week" ? { month: "short", day: "numeric" } : { month: "short" },
  );
  const name =
    by === "week"
      ? `Week of ${date.toLocaleDateString(undefined, { month: "long", day: "numeric" })}`
      : date.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <li className={percent === null ? styles.empty : undefined}>
      <span className={styles.drawn} aria-hidden="true">
        <span className={styles.percent}>
          {percent === null ? "–" : `${percent}%`}
        </span>
        <span className={styles.track}>
          <span className={styles.bar} style={{ height: `${percent ?? 0}%` }} />
        </span>
        <span className={styles.label}>{label}</span>
      </span>
      <span className={styles.hidden}>
        {name}:{" "}
        {percent === null
          ? "nothing due"
          : `${done} of ${due} due days done, ${percent}%`}
      </span>
    </li>
  );
}
