import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api.js";
import styles from "./AddHabit.module.css";
import form from "./Form.module.css";
import { useFocusInvalid, useStillHere, without } from "./formHooks.js";

// In the API's order, so a day's index is its number. 0 is Sunday.
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function AddHabit() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [days, setDays] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // The server's message for each input, until that input changes.
  const [fields, setFields] = useState({});
  const [added, setAdded] = useState(null);
  const formRef = useFocusInvalid(error);
  const nameRef = useRef(null);
  const stillHere = useStillHere();

  const formError =
    error && Object.keys(error.fields).length === 0 ? error.message : null;
  const everyDay = days.length === DAYS.length;

  function changeDays(next) {
    setDays(next);
    setFields(without("days"));
  }

  function toggleDay(day, checked) {
    changeDays(
      checked ? [...days, day] : days.filter((other) => other !== day),
    );
  }

  function toggleEveryDay(checked) {
    changeDays(checked ? DAYS.map((label, day) => day) : []);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    setAdded(null);
    try {
      const { habit } = await api("POST", "/api/habits", { name, days });
      setName("");
      setDays([]);
      setAdded(habit.name);
      // Ready for the next one.
      nameRef.current?.focus();
    } catch (err) {
      if (err.status === 401) {
        if (stillHere.current) navigate("/login");
        return;
      }
      setError(err);
      setFields(err.fields);
    }
    setSending(false);
  }

  return (
    <>
      <h1>Add habit</h1>
      {/* noValidate so the server's messages are the ones people see. */}
      <form
        className={form.form}
        noValidate
        onSubmit={handleSubmit}
        ref={formRef}
      >
        <div className={form.field}>
          <label htmlFor="name">Name</label>
          <input
            className={form.input}
            id="name"
            type="text"
            autoComplete="off"
            // Success clears the form, so nothing new can go in while sending.
            readOnly={sending}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setFields(without("name"));
            }}
            ref={nameRef}
            aria-invalid={Boolean(fields.name)}
            aria-describedby={fields.name ? "name-error" : undefined}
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
        {formError && (
          <p className={form.error} role="alert">
            {formError}
          </p>
        )}
        <button className={form.button} type="submit" aria-disabled={sending}>
          Add habit
        </button>
        {/* Always on the page, so screen readers hear the text arrive. */}
        <p className={form.success} role="status">
          {added && `Added ${added}`}
        </p>
      </form>
    </>
  );
}
