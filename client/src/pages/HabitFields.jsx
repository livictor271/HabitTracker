import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { DAYS } from "./days.js";
import form from "./Form.module.css";
import styles from "./HabitFields.module.css";

// The name, category, days and reminder inputs, for adding a habit and for
// editing one. The page keeps the values and the server's messages (fields),
// and hears every change.
export default function HabitFields({
  name,
  category,
  days,
  reminder,
  fields,
  sending,
  nameRef,
  onNameChange,
  onCategoryChange,
  onDaysChange,
  onReminderChange,
}) {
  const categories = useCategories(sending);
  const everyDay = days.length === DAYS.length;
  const reminderRef = useRef(null);

  function toggleDay(day, checked) {
    onDaysChange(
      checked ? [...days, day] : days.filter((other) => other !== day),
    );
  }

  function toggleEveryDay(checked) {
    onDaysChange(checked ? DAYS.map((label, day) => day) : []);
  }

  // Most browsers have no easy way to empty a time input. The button goes
  // once it's empty, so focus goes back to the input.
  function clearReminder() {
    if (sending) return;
    onReminderChange("");
    reminderRef.current.focus();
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
      <div className={form.field}>
        <label htmlFor="category">Category (optional)</label>
        <input
          className={form.input}
          id="category"
          type="text"
          list="categories"
          autoComplete="off"
          readOnly={sending}
          value={category}
          onChange={(event) => onCategoryChange(event.target.value)}
          aria-invalid={Boolean(fields.category)}
          aria-describedby={
            fields.category ? "category-hint category-error" : "category-hint"
          }
        />
        <p className={form.hint} id="category-hint">
          Habits in the same category are listed together.
        </p>
        {fields.category && (
          <p className={form.error} id="category-error">
            {fields.category}
          </p>
        )}
        <datalist id="categories">
          {categories.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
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
      <div className={form.field}>
        <label htmlFor="reminder">Reminder (optional)</label>
        <div className={styles.reminder}>
          <input
            className={`${form.input} ${styles.time}`}
            id="reminder"
            type="time"
            readOnly={sending}
            value={reminder}
            onChange={(event) => onReminderChange(event.target.value)}
            aria-invalid={Boolean(fields.reminder)}
            aria-describedby={
              fields.reminder ? "reminder-hint reminder-error" : "reminder-hint"
            }
            ref={reminderRef}
          />
          {reminder && (
            <button
              className={styles.clear}
              type="button"
              aria-label="Clear reminder"
              aria-disabled={sending}
              onClick={clearReminder}
            >
              Clear
            </button>
          )}
        </div>
        <p className={form.hint} id="reminder-hint">
          You get an email at this time on the days it's due, if it isn't
          checked off by then. It goes by this device's time zone.
        </p>
        {fields.reminder && (
          <p className={form.error} id="reminder-error">
            {fields.reminder}
          </p>
        )}
      </div>
    </>
  );
}

// The categories the user's habits have, which the Category box suggests.
// Loaded again after each send, since a save can add one or leave one unused.
function useCategories(sending) {
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    if (sending) return;
    // False once a send starts or the page is gone, so an old reply is dropped.
    let current = true;
    api("GET", "/api/categories").then(
      (data) => {
        if (current) setCategories(data.categories);
      },
      // They're only suggestions, so the form works without them.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [sending]);

  return categories;
}
