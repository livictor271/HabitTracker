# API

What the pages send and what the server answers, for HT-1 to HT-4, HT-6 and
HT-16. We agree on it here before either side starts coding.

**Only `GET /api/health` exists so far.** The other routes are Victor's proposal
until Sofia and Ahmed have checked them against their pages. A route that isn't
built answers 404, so use its example as fake data until it is. A pull request
that adds a route or changes a shape updates this file too.

| Story       | Route                                                  | Built |
| ----------- | ------------------------------------------------------ | ----- |
| Setup       | `GET /api/health`                                      | yes   |
| HT-1        | `POST /api/signup`                                     | no    |
| HT-2        | `POST /api/login`, `POST /api/logout`, `GET /api/me`   | no    |
| HT-3, HT-16 | `POST /api/habits`                                     | no    |
| HT-4        | `GET /api/today`, `PUT /api/habits/:id/checkins/:date` | no    |
| HT-6        | `GET /api/habits`, `PUT /api/habits/:id`               | no    |

## Rules for every route

- JSON in, JSON out. A 204 has no body.
- Ids are strings called `id`. The ones below are shortened.
- Signing up or logging in sets a session cookie. The browser sends it back by
  itself, so pages don't store anything.
- Pages call routes with `api()` from `client/src/api.js`, for example
  `api("GET", "/api/today")`.

### Errors

Every failed call answers with the same shape, and `api()` throws it as an
`Error` with `message`, `status` and `fields`.

```json
{
  "error": "Some fields need fixing.",
  "fields": { "password": "Use at least 8 characters." }
}
```

`error` is always there. `fields` is there when the problem belongs to an input,
under the same name as in the request. Both are written for the user, so show
them as they are.

| Status | Meaning                                         |
| ------ | ----------------------------------------------- |
| 400    | Something is missing or invalid                 |
| 401    | Not logged in, or the wrong email or password   |
| 404    | No such route, or no such habit on this account |
| 409    | Email already taken, or the Today list is old   |
| 500    | Our bug                                         |

### Days

`days` is a list of numbers from 0 to 6. 0 is Sunday, same as `getDay()` in
JavaScript. Always numbers, never names. At least one, no repeats, lowest first.
Every day is `[0, 1, 2, 3, 4, 5, 6]`.

### Dates

A date is a string like `"2026-11-30"`, the calendar day where the user is.
Pages never work out today's date. They show the one the server sent and send
the same string back.

The server gets it from its own clock and the time zone `api()` sends with every
request (`Time-Zone: America/New_York`). That way a late check-off counts for
the right day, and changing the clock on a phone doesn't earn a streak.

To print a date, add a time: `new Date(`${date}T12:00`)`. Without it New York
shows the day before.

## Setup

`GET /api/health` answers 200, or 503 with `"disconnected"` when the server can't
reach the database.

```json
{ "database": "connected" }
```

## HT-1 Sign up

`POST /api/signup`

```json
{ "email": "sam@example.com", "password": "correct horse" }
```

201, and the user is logged in.

```json
{ "user": { "id": "u1", "email": "sam@example.com" } }
```

- The email is trimmed and lower cased, here and at log in.
- The password needs at least 8 characters. Show that under the box from the
  start, not only after an error.
- 409 with `fields.email` if the email already has an account.

## HT-2 Log in and out

`POST /api/login` takes the same body as sign up and answers 200 with the same
`user`. 401 if they don't match, with the same message whichever one is wrong.

`POST /api/logout` has no body and answers 204.

`GET /api/me` tells the app who is logged in when it loads. 200 with the same
`user`, or `{ "user": null }`.

Every route below answers 401 if you aren't logged in, and only ever sees your
own habits.

## HT-3 Add a habit, HT-16 Every day

`POST /api/habits`

```json
{ "name": "Gym", "days": [1, 3] }
```

201

```json
{ "habit": { "id": "h1", "name": "Gym", "days": [1, 3] } }
```

`name` is 1 to 60 characters after trimming. The every day option just sends all
seven days.

## HT-4 Today

`GET /api/today` answers 200 with the habits due today, oldest first. `habits`
is empty if nothing is due.

```json
{
  "date": "2026-11-30",
  "habits": [
    { "id": "h1", "name": "Gym", "days": [1, 3], "done": false },
    { "id": "h2", "name": "Read", "days": [1], "done": true }
  ]
}
```

HT-5 adds `streak`, a whole number, to each habit here.

`PUT /api/habits/:id/checkins/:date` checks a habit off. No body, and `:date` is
the `date` the page is showing. 200 with that habit.

```json
{ "habit": { "id": "h1", "name": "Gym", "days": [1, 3], "done": true } }
```

- Sending it twice is fine, so a double tap does no harm.
- 409 if that date isn't today any more or the habit isn't due. Load the list
  again and don't resend the tap.

## HT-6 Edit a habit

`GET /api/habits` answers 200 with every habit on the account.

```json
{ "habits": [{ "id": "h1", "name": "Gym", "days": [1, 3] }] }
```

`PUT /api/habits/:id` takes the same body as adding one and answers 200 with the
same shape. Send both fields. New days count from today on, and past check-offs
stay as they were.

## Questions for Jesse

The routes follow the assumption until these are answered.

1. When does a day end? Assumed midnight where the user is, so 12:30 AM counts
   for the new day.
2. Can you check off a day that has passed? Assumed no.
3. What is the password rule? Assumed at least 8 characters and nothing else.
