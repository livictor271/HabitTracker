import styles from "./Badges.module.css";

// The streak badges a habit has earned, for the Habits page and the calendar.
// Nothing shows until it has one.
export default function Badges({ badges }) {
  if (badges.length === 0) return null;
  return (
    <ul className={styles.badges} aria-label="Badges">
      {badges.map((size) => (
        <li className={styles.badge} key={size}>
          <svg className={styles.star} viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1l1.65 4.73 5.01.11-3.99 3.03 1.45 4.79L8 10.8l-4.12 2.86 1.45-4.79-3.99-3.03 5.01-.11z" />
          </svg>
          {size} day streak
        </li>
      ))}
    </ul>
  );
}
