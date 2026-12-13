import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api.js";
import formStyles from "./Form.module.css";
import { useStillHere } from "./formHooks.js";
import styles from "./Sharing.module.css";

// The end of the Habits page. Sharing makes a link anyone can open to see the
// habits, and stopping kills that link.
export default function Sharing() {
  const navigate = useNavigate();
  const stillHere = useStillHere();
  // undefined until it has loaded, then the link's token, or null while
  // sharing is off.
  const [token, setToken] = useState(undefined);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  // Set by Share and Stop sharing, whose buttons are gone once they work, so
  // the buttons that take their place get the focus. Not when the page opens.
  const [toggled, setToggled] = useState(false);
  const linkRef = useRef(null);
  const linkId = useId();

  useEffect(() => {
    // False once the page is gone, so a late reply is dropped.
    let current = true;
    api("GET", "/api/share").then(
      (data) => {
        if (current) setToken(data.token);
      },
      (err) => {
        if (!current) return;
        if (err.status === 401) navigate("/login");
        else setError(err.message);
      },
    );
    return () => {
      current = false;
    };
  }, [navigate]);

  async function setSharing(on) {
    if (sending) return;
    setSending(true);
    setError(null);
    setStatus("");
    try {
      const data = await api(on ? "PUT" : "DELETE", "/api/share");
      setToken(data.token);
      setToggled(true);
      setStatus(
        on ? "Sharing is on." : "Sharing is off. The old link no longer works.",
      );
    } catch (err) {
      if (err.status === 401) {
        if (stillHere.current) navigate("/login");
        return;
      }
      setError(err.message);
    }
    setSending(false);
  }

  // From the page's own address, so the link is right online and on a laptop.
  const link = token ? `${window.location.origin}/shared/${token}` : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Link copied.");
    } catch {
      // Not every browser allows it. Selected, the link can be copied by hand.
      linkRef.current.focus();
      linkRef.current.select();
      setStatus("Press Ctrl+C, or Cmd+C on a Mac, to copy the link.");
    }
  }

  if (token === undefined && !error) return null;

  return (
    <section className={styles.sharing}>
      <h2 className={styles.heading}>Share with a friend</h2>
      <p className={styles.hint}>
        Anyone with the link can see your habits, the days they're due, their
        streaks and this month's calendar, without logging in. They can't change
        anything, and they don't see your email or archived habits.
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {token === null && (
        <button
          className={formStyles.button}
          type="button"
          aria-disabled={sending}
          autoFocus={toggled}
          onClick={() => setSharing(true)}
        >
          Share
        </button>
      )}
      {token && (
        <>
          <div className={formStyles.field}>
            <label htmlFor={linkId}>Link</label>
            <input
              className={formStyles.input}
              id={linkId}
              ref={linkRef}
              value={link}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </div>
          <div className={styles.actions}>
            <button
              className={formStyles.button}
              type="button"
              autoFocus={toggled}
              onClick={copy}
            >
              Copy link
            </button>
            <button
              className={styles.stop}
              type="button"
              aria-disabled={sending}
              onClick={() => setSharing(false)}
            >
              Stop sharing
            </button>
          </div>
          <p className={styles.hint}>
            Stopping kills this link for good. Sharing again makes a new one.
          </p>
        </>
      )}
      {/* Always on the page, so screen readers hear the text arrive. */}
      <p className={styles.status} role="status">
        {status}
      </p>
    </section>
  );
}
