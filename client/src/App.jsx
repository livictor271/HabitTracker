import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { api } from "./api.js";
import styles from "./App.module.css";
import AddHabit from "./pages/AddHabit.jsx";
import LogIn from "./pages/LogIn.jsx";
import SignUp from "./pages/SignUp.jsx";
import Today from "./pages/Today.jsx";

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  // undefined until the server answers, then the user or null.
  const [user, setUser] = useState(undefined);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logOutError, setLogOutError] = useState(null);

  // Asked again on every page change, so the header follows sign up, log in and
  // a session that ran out without the pages having to report it.
  useEffect(() => {
    let outdated = false;
    api("GET", "/api/me").then(
      (data) => {
        if (outdated) return;
        setUser(data.user);
        setLogOutError(null);
      },
      // No answer: keep what we knew, or show the logged out links.
      () => {
        if (!outdated) setUser((known) => known ?? null);
      },
    );
    return () => {
      outdated = true;
    };
  }, [location.key]);

  async function logOut() {
    setLoggingOut(true);
    setLogOutError(null);
    try {
      await api("POST", "/api/logout");
      setUser(null);
      navigate("/login");
    } catch (err) {
      setLogOutError(err.message);
    }
    setLoggingOut(false);
  }

  return (
    <>
      <header className="site-header">
        <Link to="/">Habit Tracker</Link>
        <nav>
          {user && (
            <>
              <NavLink to="/">Today</NavLink>
              <NavLink to="/habits/new">Add habit</NavLink>
              <button
                className={styles.logOut}
                type="button"
                disabled={loggingOut}
                onClick={logOut}
              >
                Log out
              </button>
            </>
          )}
          {user === null && (
            <>
              <NavLink to="/signup">Sign up</NavLink>
              <NavLink to="/login">Log in</NavLink>
            </>
          )}
        </nav>
        {user && logOutError && (
          <p className={styles.error} role="alert">
            {logOutError}
          </p>
        )}
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/habits/new" element={<AddHabit />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/login" element={<LogIn />} />
          <Route path="*" element={<h1>Page not found</h1>} />
        </Routes>
      </main>
    </>
  );
}
