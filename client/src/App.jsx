import { Link, NavLink, Route, Routes } from "react-router";
import AddHabit from "./pages/AddHabit.jsx";
import LogIn from "./pages/LogIn.jsx";
import SignUp from "./pages/SignUp.jsx";
import Today from "./pages/Today.jsx";

export default function App() {
  return (
    <>
      <header className="site-header">
        <Link to="/">Habit Tracker</Link>
        <nav>
          <NavLink to="/">Today</NavLink>
          <NavLink to="/habits/new">Add habit</NavLink>
          <NavLink to="/signup">Sign up</NavLink>
          <NavLink to="/login">Log in</NavLink>
        </nav>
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
