import { DAYS } from "./days.js";
import styles from "./MonthCalendar.module.css";

// What each day's mark means. Read out after the day's number, and the marked
// ones are listed in the key.
const STATUSES = {
  done: "Done",
  missed: "Missed",
  due: "Due today",
  rest: "Not due",
};

// One month of a habit in rows of seven from Sunday, for its calendar and the
// shared page. days has every date in the month, as the API sends them.
export function MonthCalendar({ days, today, labelledBy }) {
  return (
    <table className={styles.calendar} aria-labelledby={labelledBy}>
      <thead>
        <tr>
          {DAYS.map((day) => (
            <th key={day} scope="col">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks(days).map((week) => (
          <tr key={week.find(Boolean).date}>
            {week.map((day, i) =>
              day ? (
                <td
                  key={day.date}
                  className={day.status ? styles[day.status] : styles.none}
                  aria-current={day.date === today ? "date" : undefined}
                >
                  <span className={styles.date}>
                    {Number(day.date.slice(8))}
                  </span>
                  {day.status && (
                    <span className={styles.hidden}>
                      , {STATUSES[day.status]}
                    </span>
                  )}
                </td>
              ) : (
                <td key={i} />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// What the marks mean.
export function CalendarKey() {
  return (
    <ul className={styles.key}>
      {["done", "missed", "due"].map((status) => (
        <li className={styles[status]} key={status}>
          <span className={styles.date} />
          {STATUSES[status]}
        </li>
      ))}
    </ul>
  );
}

// The days in rows of seven from Sunday, with empty cells before the 1st and
// after the last day.
function weeks(days) {
  const cells = Array(new Date(`${days[0].date}T12:00`).getDay()).fill(null);
  cells.push(...days);
  while (cells.length % 7 > 0) cells.push(null);

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
