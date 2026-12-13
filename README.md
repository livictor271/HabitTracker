# Habit Tracker

Our Scrum project for SSW 555 (Agile Methods for Software Development, Stevens,
Fall 2026). You add a habit, pick the days it's due, check it off each day, and
the app keeps track of your streak.

React on the front end, Node and Express for the API, MongoDB for the database.

So far you can make an account, log in and out, reset a forgotten password, add
a habit, every day or on the days you pick, edit or archive your habits, put
them in categories, get an email reminder when one isn't checked off by a set
time, see each one's streak and badges, a calendar of its past days and how it's
going this week or month, and share them with a friend through a link (HT-1 to
HT-3, HT-16, HT-5, HT-6, HT-8 to HT-15). The API for the Today page (HT-4) and
for undoing a check-off (HT-7) is built too, but the page itself is still empty.

## Running it

You need Node 22.22 or newer and a MongoDB, either on your machine or a free
Atlas cluster.

```
git clone https://github.com/livictor271/HabitTracker.git
cd HabitTracker
npm ci
cp server/.env.example server/.env
npm run dev
```

The app is at http://localhost:5173. To check that everything is connected, open
http://localhost:5173/api/health. It should say `{"database":"connected"}`.

`server/.env` points at a local MongoDB. The comment in it says what to change
for Atlas. If you can't reach Atlas, your IP probably isn't on its access list, or
your network blocks port 27017.

If you only work on pages you can skip the database. The server stops with a
message and the pages still load, but calls to the API fail. Once the database is
up, run `npm run dev` again.

Reminder and password reset emails aren't sent from a laptop. The server prints
each one in the terminal instead, so you can see what would have gone out and
open a reset link from there.

| Command          | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `npm run dev`    | API on 3000 and pages on 5173, both update when you save     |
| `npm test`       | Server tests, most are skipped if MongoDB isn't running      |
| `npm run lint`   | ESLint and a formatting check                                |
| `npm run format` | Fix the formatting with Prettier                             |
| `npm run build`  | Build the pages into `client/dist`                           |
| `npm start`      | Run the API. Serves the built pages if `NODE_ENV=production` |

## Where things are

- `client/src/pages` has one file per page, and the pieces the forms share.
- `client/src/App.jsx` has the routes and the navigation.
- `client/src/api.js` is how pages call the API.
- `client/src/index.css` has the few styles every page shares.
- `server/src/app.js` puts the Express app together, and `server/src/index.js`
  connects to the database and starts it.
- `server/src/routes` has the API routes and `server/src/models` what we store.
- `server/src/reminders.js` looks for reminder emails to send every minute, and
  `server/src/email.js` sends them and the password reset links.
- `docs/api.md` says what each route takes and returns.

## Who does what

Jesse Rodriguez is Product Owner and Newman Corriette is Scrum Master. Victor Li,
Sofia Martinez and Ahmed Tajwar are the developers.

Victor does the API, the habit list and the edit page. Sofia has `SignUp.jsx`,
`LogIn.jsx`, `AddHabit.jsx` and the header, and Ahmed has `Today.jsx`. The rest
of the backlog gets owners as we go, and Newman keeps track of who has what.

## Making a change

1. Branch off `main` and name it after the story, like `ht-4-today-page`.
2. If it needs the API, check `docs/api.md` first. Agree on changes there before
   either side codes.
3. Run `npm run lint` and `npm test`, then open a pull request. Keep it small.
4. Another developer reviews it and it gets merged.
5. The story is done once Jesse has checked it against its acceptance criteria.

A few things that keep us out of each other's way:

- A page's styles go in a CSS module next to it, like `Today.module.css`. Start
  every selector with a class, a bare `li` in there changes every page.
- `App.jsx`, `index.css` and `api.js` are shared. Tell the others before changing
  one, and merge that change on its own.
- Install packages from the top folder with `-w`, like
  `npm install some-package -w client`.
- Import routing from `react-router`. The older `react-router-dom` package breaks
  the app.
