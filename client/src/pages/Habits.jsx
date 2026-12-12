import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.js";
import { DAYS } from "./days.js";
import styles from "./Habits.module.css";

export default function Habits() {
  const navigate = useNavigate();
  // null until the list has loaded.
  const [habits, setHabits] = useState(null);
  const [error, setError] = useState(null);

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

  return (
    <>
      <h1>Habits</h1>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {habits?.length === 0 && (
        <p>
          No habits yet. <Link to="/habits/new">Add one</Link>
        </p>
      )}
      {habits?.length > 0 && (
        <ul className={styles.list}>
          {habits.map((habit) => (
            <li className={styles.habit} key={habit.id}>
              <div>
                <p className={styles.name}>{habit.name}</p>
                <p className={styles.days}>{describeDays(habit.days)}</p>
              </div>
              <Link
                className={styles.edit}
                to={`/habits/${habit.id}/edit`}
                aria-label={`Edit ${habit.name}`}
              >
                Edit
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// Like "Mon, Wed", or "Every day".
function describeDays(days) {
  if (days.length === DAYS.length) return "Every day";
  return days.map((day) => DAYS[day]).join(", ");
}
