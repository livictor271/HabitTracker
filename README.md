# Habit Tracker

Our Scrum project for SSW 555 (Agile Methods for Software Development, Stevens,
Fall 2026). You add a habit, pick the days it's due, check it off each day, and
the app keeps track of your streak.

React on the front end, Node and Express for the API, MongoDB for the database.

Right now the repo only has the base we all build on. The server runs, connects
to MongoDB and has sessions set up, and the four main pages are routed but empty.
You can't sign up, add a habit, or check anything off yet.

## Running it

You need Node 22.22 or newer and a MongoDB, either on your machine or a free
Atlas cluster.

```
git clone https://github.com/livictor271/HabitTracker.git
cd HabitTracker
npm install
cp server/.env.example server/.env
npm run dev
```

The app is at http://localhost:5173. To check that everything is connected, open
http://localhost:5173/api/health. It should say `{"database":"connected"}`.

`server/.env` points at a local MongoDB. The comment in it says what to change
for Atlas. If Atlas refuses the connection, your IP probably isn't on the
cluster's access list (Network Access in Atlas).

If you only work on pages you can skip the database. The server stops with a
message, the pages still load, and calls to the API fail until it's running.

| Command          | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `npm run dev`    | API on 3000 and pages on 5173, both restart when you save    |
| `npm test`       | Server tests, no database needed                             |
| `npm run lint`   | ESLint and a formatting check                                |
| `npm run format` | Fix the formatting with Prettier                             |
| `npm run build`  | Build the pages into `client/dist`                           |
| `npm start`      | Run the API. Serves the built pages if `NODE_ENV=production` |

## Where things are

- `client/src/pages` has one file per page.
- `client/src/App.jsx` has the routes and the navigation.
- `client/src/api.js` is how pages call the API.
- `client/src/index.css` has the styles every page shares. The colors are
  variables at the top.
- `server/src/app.js` puts the Express app together, and `server/src/index.js`
  connects to the database and starts it.
- `server/src/routes` has the API routes.
- `docs/api.md` says what each route takes and returns.

## Who does what

Jesse Rodriguez is Product Owner and Newman Corriette is Scrum Master. Victor Li,
Sofia Martinez and Ahmed Tajwar are the developers.

| Story               | Page                  | API    |
| ------------------- | --------------------- | ------ |
| HT-1 Sign up        | Sofia, `SignUp.jsx`   | Victor |
| HT-2 Log in and out | Sofia, `LogIn.jsx`    | Victor |
| HT-3 Add a habit    | Sofia, `AddHabit.jsx` | Victor |
| HT-16 Every day     | Sofia, `AddHabit.jsx` | none   |
| HT-4 Today          | Ahmed, `Today.jsx`    | Victor |
| HT-6 Edit a habit   | not assigned yet      | Victor |

The rest of the backlog gets split up in sprint planning.

## Making a change

1. Branch off `main` and name it after the story, like `ht-4-today-page`.
2. If it needs the API, check `docs/api.md` first. Agree on changes there before
   either side codes.
3. Run `npm run lint` and `npm test`, then open a pull request. Keep it small.
4. Another developer reviews it and it gets merged.
5. The story is done once Jesse has checked it against its acceptance criteria.

A few things that keep us out of each other's way:

- A page's styles go in a CSS module next to it, like `Today.module.css`.
- `App.jsx`, `index.css` and `api.js` are shared. Tell the others before changing
  one, and merge that change on its own.
- Install packages from the top folder with `-w`, like
  `npm install some-package -w client`.
- Import routing from `react-router`. The older `react-router-dom` package breaks
  the app.
