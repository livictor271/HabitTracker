import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api.js";
import styles from "./Form.module.css";
import { useStillHere } from "./formHooks.js";

export default function LogIn({ onLogIn }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const stillHere = useStillHere();

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const { user } = await api("POST", "/api/login", { email, password });
      // Even if they've left this page, the header has to know.
      onLogIn(user);
      if (stillHere.current) navigate("/");
    } catch (err) {
      setError(err);
      setSending(false);
    }
  }

  return (
    <>
      <h1>Log in</h1>
      {/* noValidate so the server's messages are the ones people see. */}
      <form className={styles.form} noValidate onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="email">Email</label>
          <input
            className={styles.input}
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="password">Password</label>
          <input
            className={styles.input}
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {/* Log in never blames one input, so there are no field messages. */}
        {error && (
          <p className={styles.error} role="alert">
            {error.message}
          </p>
        )}
        <button className={styles.button} type="submit" aria-disabled={sending}>
          Log in
        </button>
      </form>
      <p>
        {/* Takes the email along, so it doesn't have to be typed again. */}
        <Link to="/forgot-password" state={{ email }}>
          Forgot your password?
        </Link>
      </p>
      <p>
        No account? <Link to="/signup">Sign up</Link>
      </p>
    </>
  );
}
