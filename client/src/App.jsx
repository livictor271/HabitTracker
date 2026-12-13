import { useEffect, useRef, useState } from "react";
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
import EditHabit from "./pages/EditHabit.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import HabitCalendar from "./pages/HabitCalendar.jsx";
import Habits from "./pages/Habits.jsx";
import LogIn from "./pages/LogIn.jsx";
import Progress from "./pages/Progress.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import SharedHabits from "./pages/SharedHabits.jsx";
import SignUp from "./pages/SignUp.jsx";
import Today from "./pages/Today.jsx";

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  // undefined until the server answers, then the user or null.
  const [user, setUser] = useState(undefined);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logOutError, setLogOutError] = useState(null);
  // Counts what we've asked or been told, so an old answer can't undo a newer one.
  const latest = useRef(0);

  // For logging in and out, which beat any /api/me still on its way.
  function changeUser(next) {
    latest.current += 1;
    setUser(next);
  }

  // Asked again on every page change, to catch a session that ran out.
  useEffect(() => {
    setLogOutError(null);
    latest.current += 1;
    const asked = latest.current;
    api("GET", "/api/me").then(
      (data) => {
        if (asked === latest.current) setUser(data.user);
      },
      // No answer: keep what we knew, or show the logged out links.
      () => {
        if (asked === latest.current) setUser((known) => known ?? null);
      },
    );
  }, [location.key]);

  async function logOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogOutError(null);
    try {
      await api("POST", "/api/logout");
      changeUser(null);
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
              {/* end, so it isn't underlined on the add habit page too. */}
              <NavLink to="/habits" end>
                Habits
              </NavLink>
              <NavLink to="/habits/new">Add habit</NavLink>
              <NavLink to="/progress">Progress</NavLink>
              <button
                className={styles.logOut}
                type="button"
                aria-disabled={loggingOut}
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
          <Route path="/habits" element={<Habits />} />
          <Route path="/habits/new" element={<AddHabit />} />
          <Route path="/habits/:id/edit" element={<EditHabit />} />
          <Route path="/habits/:id/calendar" element={<HabitCalendar />} />
          <Route path="/progress" element={<Progress />} />
          {/* Opened from a shared link, logged in or not. */}
          <Route path="/shared/:token" element={<SharedHabits />} />
          <Route path="/signup" element={<SignUp onLogIn={changeUser} />} />
          <Route path="/login" element={<LogIn onLogIn={changeUser} />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          {/* Opened from the email the forgot password page sends. */}
          <Route
            path="/reset-password/:token"
            element={<ResetPassword onLogIn={changeUser} />}
          />
          <Route path="*" element={<h1>Page not found</h1>} />
        </Routes>
      </main>
    </>
  );
}
