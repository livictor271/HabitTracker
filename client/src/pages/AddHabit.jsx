import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api.js";
import form from "./Form.module.css";
import HabitFields from "./HabitFields.jsx";
import { useFocusInvalid, useStillHere, without } from "./formHooks.js";

export default function AddHabit() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [days, setDays] = useState([]);
  // Like "07:30", or "" for none.
  const [reminder, setReminder] = useState("");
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

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    setAdded(null);
    try {
      const { habit } = await api("POST", "/api/habits", {
        name,
        days,
        category,
        reminder,
      });
      setName("");
      setCategory("");
      setDays([]);
      setReminder("");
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
        <HabitFields
          name={name}
          category={category}
          days={days}
          reminder={reminder}
          fields={fields}
          sending={sending}
          nameRef={nameRef}
          onNameChange={(next) => {
            setName(next);
            setFields(without("name"));
          }}
          onCategoryChange={(next) => {
            setCategory(next);
            setFields(without("category"));
          }}
          onDaysChange={(next) => {
            setDays(next);
            setFields(without("days"));
          }}
          onReminderChange={(next) => {
            setReminder(next);
            setFields(without("reminder"));
          }}
        />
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
