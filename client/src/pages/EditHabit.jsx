import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../api.js";
import form from "./Form.module.css";
import HabitFields from "./HabitFields.jsx";
import { useFocusInvalid, useStillHere, without } from "./formHooks.js";

export default function EditHabit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [days, setDays] = useState([]);
  // Like "07:30", or "" for none.
  const [reminder, setReminder] = useState("");
  // The form shows once the habit has loaded. If it can't, loadError says why.
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // The server's message for each input, until that input changes.
  const [fields, setFields] = useState({});
  const [saved, setSaved] = useState(null);
  const formRef = useFocusInvalid(error);
  const stillHere = useStillHere();

  // There's no route for one habit, so this finds it in the list.
  useEffect(() => {
    // False once the page is gone, so a late reply is dropped.
    let current = true;
    api("GET", "/api/habits").then(
      ({ habits }) => {
        if (!current) return;
        const habit = habits.find((other) => other.id === id);
        if (!habit) {
          setLoadError("That habit isn't on your account.");
          return;
        }
        setName(habit.name);
        setCategory(habit.category ?? "");
        setDays(habit.days);
        setReminder(habit.reminder ?? "");
        setLoaded(true);
      },
      (err) => {
        if (!current) return;
        if (err.status === 401) navigate("/login");
        else setLoadError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [id, navigate]);

  const formError =
    error && Object.keys(error.fields).length === 0 ? error.message : null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    setSaved(null);
    try {
      const { habit } = await api("PUT", `/api/habits/${id}`, {
        name,
        days,
        category,
        reminder,
      });
      // As the server keeps it: the name trimmed, the days in order, and the
      // category spelled the way the user's other habits have it.
      setName(habit.name);
      setCategory(habit.category ?? "");
      setDays(habit.days);
      setReminder(habit.reminder ?? "");
      setSaved(habit.name);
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
      <h1>Edit habit</h1>
      {loadError && (
        <p className={form.error} role="alert">
          {loadError}
        </p>
      )}
      {/* noValidate so the server's messages are the ones people see. */}
      {loaded && (
        <form
          className={form.form}
          noValidate
          onSubmit={handleSubmit}
          ref={formRef}
        >
          <HabitFields
            name={name}
            category={category}
            days={days}
            reminder={reminder}
            fields={fields}
            sending={sending}
            onNameChange={(next) => {
              setName(next);
              setFields(without("name"));
              setSaved(null);
            }}
            onCategoryChange={(next) => {
              setCategory(next);
              setFields(without("category"));
              setSaved(null);
            }}
            onDaysChange={(next) => {
              setDays(next);
              setFields(without("days"));
              setSaved(null);
            }}
            onReminderChange={(next) => {
              setReminder(next);
              setFields(without("reminder"));
              setSaved(null);
            }}
          />
          {formError && (
            <p className={form.error} role="alert">
              {formError}
            </p>
          )}
          <button className={form.button} type="submit" aria-disabled={sending}>
            Save changes
          </button>
          {/* Always in the form, so screen readers hear the text arrive. */}
          <p className={form.success} role="status">
            {saved && `Saved ${saved}`}
          </p>
        </form>
      )}
    </>
  );
}
