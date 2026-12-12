import { DAYS } from "./days.js";
import form from "./Form.module.css";
import styles from "./HabitFields.module.css";

// The name and days inputs, for adding a habit and for editing one. The page
// keeps the values and the server's messages (fields), and hears every change.
export default function HabitFields({
  name,
  days,
  fields,
  sending,
  nameRef,
  onNameChange,
  onDaysChange,
}) {
  const everyDay = days.length === DAYS.length;

  function toggleDay(day, checked) {
    onDaysChange(
      checked ? [...days, day] : days.filter((other) => other !== day),
    );
  }

  function toggleEveryDay(checked) {
    onDaysChange(checked ? DAYS.map((label, day) => day) : []);
  }

  return (
    <>
      <div className={form.field}>
        <label htmlFor="name">Name</label>
        <input
          className={form.input}
          id="name"
          type="text"
          autoComplete="off"
          // Success replaces what's here, so nothing new can go in while sending.
          readOnly={sending}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          aria-invalid={Boolean(fields.name)}
          aria-describedby={fields.name ? "name-error" : undefined}
          ref={nameRef}
        />
        {fields.name && (
          <p className={form.error} id="name-error">
            {fields.name}
          </p>
        )}
      </div>
      <fieldset
        className={styles.days}
        disabled={sending}
        aria-describedby={fields.days ? "days-error" : undefined}
      >
        <legend className={styles.legend}>Days</legend>
        <label className={`${styles.day} ${styles.everyDay}`}>
          <input
            type="checkbox"
            checked={everyDay}
            onChange={(event) => toggleEveryDay(event.target.checked)}
            aria-invalid={Boolean(fields.days)}
          />
          Every day
        </label>
        <div className={styles.list}>
          {DAYS.map((label, day) => (
            <label className={styles.day} key={label}>
              <input
                type="checkbox"
                checked={days.includes(day)}
                onChange={(event) => toggleDay(day, event.target.checked)}
                aria-invalid={Boolean(fields.days)}
              />
              {label}
            </label>
          ))}
        </div>
        {fields.days && (
          <p className={form.error} id="days-error">
            {fields.days}
          </p>
        )}
      </fieldset>
    </>
  );
}
