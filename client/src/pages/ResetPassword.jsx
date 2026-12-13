import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../api.js";
import styles from "./Form.module.css";
import { useFocusInvalid, useStillHere, without } from "./formHooks.js";

// Opened from the link in a password reset email. Saving the new password logs
// the account in here and out everywhere else.
export default function ResetPassword({ onLogIn }) {
  const { token } = useParams();
  const navigate = useNavigate();
  const path = `/api/password-reset/${encodeURIComponent(token)}`;
  // The account the link is for, once the server has said the link works.
  const [email, setEmail] = useState(null);
  // Why the form can't show: the link is dead, or the server couldn't say.
  const [loadError, setLoadError] = useState(null);
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // The server's message for each input, until that input changes.
  const [fields, setFields] = useState({});
  const formRef = useFocusInvalid(error);
  const stillHere = useStillHere();

  useEffect(() => {
    // False once the page or the link changes, so a late reply is dropped.
    let current = true;
    api("GET", path).then(
      (data) => {
        if (current) setEmail(data.email);
      },
      (err) => {
        if (current) setLoadError(err);
      },
    );
    return () => {
      current = false;
    };
  }, [path]);

  const formError =
    error && Object.keys(error.fields).length === 0 ? error.message : null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setFields({});
    try {
      const { user } = await api("POST", path, { password });
      // Even if they've left this page, the header has to know.
      onLogIn(user);
      // Replacing the link in the history, so Back doesn't open it again and
      // find it used.
      if (stillHere.current) navigate("/", { replace: true });
    } catch (err) {
      // The link ran out or was used in another tab while this was open, so
      // the form makes way for the message.
      if (err.status === 404) {
        setLoadError(err);
      } else {
        setError(err);
        setFields(err.fields);
      }
      setSending(false);
    }
  }

  return (
    <>
      <h1>Choose a new password</h1>
      {loadError && (
        <>
          <p className={styles.error} role="alert">
            {loadError.message}
          </p>
          {loadError.status === 404 && (
            <p>
              <Link to="/forgot-password">Ask for a new link</Link>
            </p>
          )}
        </>
      )}
      {email && !loadError && (
        <>
          <p className={styles.account}>For {email}.</p>
          {/* noValidate so the server's messages are the ones people see. */}
          <form
            className={styles.form}
            noValidate
            onSubmit={handleSubmit}
            ref={formRef}
          >
            {/* Tells password managers which account to save it for. */}
            <input
              type="email"
              autoComplete="username"
              value={email}
              readOnly
              hidden
            />
            <div className={styles.field}>
              <label htmlFor="password">New password</label>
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
            <button
              className={styles.button}
              type="submit"
              aria-disabled={sending}
            >
              Save password
            </button>
          </form>
        </>
      )}
    </>
  );
}
