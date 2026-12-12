import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.js";
import styles from "./Form.module.css";
import { useFocusInvalid, useStillHere, without } from "./formHooks.js";

export default function SignUp({ onLogIn }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // The server's message for each input, until that input changes.
  const [fields, setFields] = useState({});
  const formRef = useFocusInvalid(error);
  const stillHere = useStillHere();

  const formError =
    error && Object.keys(error.fields).length === 0 ? error.message : null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    try {
      const { user } = await api("POST", "/api/signup", { email, password });
      // Even if they've left this page, the header has to know.
      onLogIn(user);
      if (stillHere.current) navigate("/");
    } catch (err) {
      setError(err);
      setFields(err.fields);
      setSending(false);
    }
  }

  return (
    <>
      <h1>Sign up</h1>
      {/* noValidate so the server's messages are the ones people see. */}
      <form
        className={styles.form}
        noValidate
        onSubmit={handleSubmit}
        ref={formRef}
      >
        <div className={styles.field}>
          <label htmlFor="email">Email</label>
          <input
            className={styles.input}
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setFields(without("email"));
            }}
            aria-invalid={Boolean(fields.email)}
            aria-describedby={fields.email ? "email-error" : undefined}
          />
          {fields.email && (
            <p className={styles.error} id="email-error">
              {fields.email}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Password</label>
          <input
            className={styles.input}
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setFields(without("password"));
            }}
            aria-invalid={Boolean(fields.password)}
            aria-describedby="password-note"
          />
          {/* The server's message repeats the rule, so it takes the hint's place. */}
          <p
            className={fields.password ? styles.error : styles.hint}
            id="password-note"
          >
            {fields.password ?? "Use at least 8 characters."}
          </p>
        </div>
        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
        <button className={styles.button} type="submit" aria-disabled={sending}>
          Sign up
        </button>
      </form>
      <p>
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </>
  );
}
