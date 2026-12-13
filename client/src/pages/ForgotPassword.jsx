import { useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../api.js";
import styles from "./Form.module.css";
import { useFocusInvalid, without } from "./formHooks.js";

// Opened from "Forgot your password?" on the log in page. It says the same
// thing whether or not the email has an account, like the server does.
export default function ForgotPassword() {
  const location = useLocation();
  // Starts with whatever was typed on the log in page.
  const [email, setEmail] = useState(location.state?.email ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // The server's message for each input, until that input changes.
  const [fields, setFields] = useState({});
  // The email the last link was asked for.
  const [askedFor, setAskedFor] = useState(null);
  const formRef = useFocusInvalid(error);

  const formError =
    error && Object.keys(error.fields).length === 0 ? error.message : null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    setAskedFor(null);
    try {
      await api("POST", "/api/password-reset", { email });
      setAskedFor(email.trim());
    } catch (err) {
      setError(err);
      setFields(err.fields);
    }
    setSending(false);
  }

  return (
    <>
      <h1>Reset your password</h1>
      <p>
        Enter the email you signed up with, and we'll send you a link to choose
        a new password.
      </p>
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
              setAskedFor(null);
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
        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
        <button className={styles.button} type="submit" aria-disabled={sending}>
          Send link
        </button>
        {/* Always in the form, so screen readers hear the text arrive. */}
        <p className={styles.success} role="status">
          {askedFor &&
            `If ${askedFor} has an account, an email with a link to choose a new password is on its way. The link works for an hour. If you don't see the email in a few minutes, look in your spam folder.`}
        </p>
      </form>
      <p>
        Remembered it? <Link to="/login">Log in</Link>
      </p>
    </>
  );
}
