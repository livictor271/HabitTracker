# API

What the pages send and what the server sends back, for HT-1 to HT-16. We agree
on it here before either side starts coding.

A proposed route is Victor's suggestion until whoever builds its page has checked
it and marked it agreed. Use its example as fake data until it's built. A pull
request that adds a route or changes a shape updates this file too.

| Story       | Route                                                           | Status |
| ----------- | --------------------------------------------------------------- | ------ |
| Setup       | `GET /api/health`                                               | built  |
| HT-1        | `POST /api/signup`                                              | built  |
| HT-2        | `POST /api/login`, `POST /api/logout`, `GET /api/me`            | built  |
| HT-3, HT-16 | `POST /api/habits`                                              | built  |
| HT-4        | `GET /api/today`, `PUT /api/habits/:id/checkins/:date`          | built  |
| HT-5        | `streak` on the habits the routes send back                     | built  |
| HT-6        | `GET /api/habits`, `PUT /api/habits/:id`                        | built  |
| HT-7        | `DELETE /api/habits/:id/checkins/:date`                         | built  |
| HT-8        | `PUT /api/habits/:id/archive`, `DELETE /api/habits/:id/archive` | built  |
| HT-9        | `reminder` on habits, and the emails it sends                   | built  |
| HT-10       | `GET /api/habits/:id/calendar`                                  | built  |
| HT-11       | `GET /api/progress`                                             | built  |
| HT-12       | `category` on habits, `GET /api/categories`                     | built  |
| HT-13       | `badges` on the habit list, `earned` when checking off          | built  |
| HT-14       | `GET`, `PUT` and `DELETE /api/share`, `GET /api/shared/:token`  | built  |
| HT-15       | `POST /api/password-reset`, `GET` and `POST` with `/:token`     | built  |

## Rules for every route

- JSON in, JSON out. A 204 has no body.
- Ids are strings called `id`. The ones below are shortened.
- Signing up, logging in or saving a new password sets a session cookie. The
  browser sends it back by itself, so pages don't store anything. It lasts until
  you log out, don't use the app for 30 days, or reset the password in another
  browser.
- Pages call routes with `api()` from `client/src/api.js`, for example
  `api("GET", "/api/today")`.

### Errors

Every failed call except `/api/health` returns the same shape, and `api()` throws
it as an `Error` with `message`, `status` and `fields`.

```json
{
  "error": "Some fields need fixing.",
  "fields": { "password": "Use at least 8 characters." }
}
```

`error` is always there. `fields` is there when the problem belongs to an input,
under the same name as in the request. The messages from the routes below are
written for the user, so show them as they are.

| Status | Meaning                                             |
| ------ | --------------------------------------------------- |
| 400    | Something is missing or invalid                     |
| 401    | Not logged in, or the wrong email or password       |
| 404    | No such route, habit on this account or a dead link |
| 409    | Email already taken, or the Today list is old       |
| 500    | Our bug, or the database is down                    |
| 502, 0 | The server isn't running                            |

A page that gets a 401 sends the visitor to `/login`. On the log in page a 401
means the wrong email or password, so that page shows the message.

### Days

`days` is a list of numbers from 0 to 6. 0 is Sunday, same as `getDay()` in
JavaScript. Always numbers, never names. Send them in any order. The server drops
repeats and returns lowest first. An empty list, or anything that isn't a whole
number from 0 to 6, is a 400 with `fields.days`.

### Dates

A date is a string like `"2026-11-30"`, the calendar day where the user is.
Pages never work out today's date. They show the one the server sent and send
the same string back.

The server gets it from its own clock and the time zone `api()` sends with every
request (`Time-Zone: America/New_York`). A missing or unknown zone counts as UTC.

To print a date or get its weekday, add a time: `new Date(date + "T12:00")`.
Without it New York gets the day before.

## Setup

`GET /api/health` returns 200, or 503 with `"disconnected"` when the server can't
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

- The email has to look like sam@example.com, at most 254 characters. It is
  trimmed and lower cased, here and at log in.
- The password needs at least 8 characters. Show that under the box from the
  start, not only after an error.
- 409 with `fields.email` if the email already has an account.

## HT-2 Log in and out

`POST /api/login` takes the same body as sign up and returns 200 with the same
`user`. 401 if they don't match an account, with the same message whichever one
is wrong or missing.

`POST /api/logout` has no body and returns 204.

`GET /api/me` tells the app who is logged in when it loads. 200 with the same
`user`, or `{ "user": null }`.

Every route below returns 401 if you aren't logged in, and only ever sees your
own habits. The shared link (HT-14) and password reset (HT-15) routes are the
exceptions, and their sections say so.

## HT-3 Add a habit, HT-16 Every day

`POST /api/habits`

```json
{ "name": "Gym", "days": [1, 3], "category": "Fitness", "reminder": "07:30" }
```

201

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30"
  }
}
```

`name` is 1 to 60 characters after trimming. The every day option just sends all
seven days. `category` and `reminder` are optional, see HT-12 and HT-9.

## HT-4 Today

`GET /api/today` returns 200 with the habits due today, oldest first. `habits`
is empty if nothing is due. Load it again when the tab comes back into view, the
day may have changed.

```json
{
  "date": "2026-11-30",
  "habits": [
    {
      "id": "h1",
      "name": "Gym",
      "days": [1, 3],
      "category": "Fitness",
      "reminder": "07:30",
      "done": false,
      "streak": 4
    },
    {
      "id": "h2",
      "name": "Read",
      "days": [1],
      "category": null,
      "reminder": null,
      "done": true,
      "streak": 1
    }
  ]
}
```

`streak` is explained under HT-5.

`PUT /api/habits/:id/checkins/:date` checks a habit off. No body, and `:date` is
the `date` the page is showing. 200 with that habit, its new streak and the
badge it earned, if any (`earned`, see HT-13).

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30",
    "done": true,
    "streak": 5,
    "earned": null
  }
}
```

- Sending it twice is fine, so a double tap does no harm.
- 409 unless that date is today and the habit is due. Load the list again and
  don't resend the tap.
- 404 if the habit isn't on your account.

## HT-5 Streaks

There's no new route. Every habit from `GET /api/today` and `GET /api/habits`
has a `streak`, a whole number, and so does the habit that checking off,
undoing, archiving and restoring send back. A page can show the new number
without loading the list again.

The streak is how many times in a row the habit was checked off on the days
it's due, counting back from today.

- Days the habit isn't due are skipped. Gym on Mondays and Wednesdays, checked
  off on both days last week and on Monday this week, has a streak of 3.
- Today counts once it's checked off. Until then it doesn't end the streak, so a
  habit checked off yesterday keeps its streak all day today.
- Any other due day that wasn't checked off ends the streak. That includes the
  due days a habit spends archived.
- Changing a habit's days doesn't rewrite the past. Each day before the change
  is judged by the days the habit had then.

## HT-6 Edit a habit

`GET /api/habits` returns 200 with every habit on the account, oldest first.
Each one says whether it's archived (HT-8) and has its streak (HT-5) and its
badges (HT-13).

```json
{
  "habits": [
    {
      "id": "h1",
      "name": "Gym",
      "days": [1, 3],
      "category": "Fitness",
      "reminder": "07:30",
      "archived": false,
      "streak": 4,
      "badges": [7]
    }
  ]
}
```

`PUT /api/habits/:id` takes the same body as `POST /api/habits`. Send every
field, since a missing `category` takes the habit out of its category and a
missing `reminder` turns its reminder off. It returns 200 with the habit, in the
same shape as adding one.

```json
{
  "habit": {
    "id": "h1",
    "name": "Run",
    "days": [2, 5],
    "category": "Fitness",
    "reminder": "07:30"
  }
}
```

- 400 with `fields` if `name`, `days`, `category` or `reminder` breaks a rule.
  The rules and the messages are the same as when adding.
- 401 if you aren't logged in.
- 404 if the habit isn't on your account.
- The new days count from today, so the habit joins or leaves the Today list
  right away. Past check-offs stay as they were, and the days before today go by
  the old days for the streak.

## HT-7 Undo a check-off

`DELETE /api/habits/:id/checkins/:date` takes a check-off back, for a mis-tap.
No body, and `:date` is the `date` the page is showing, like when checking off.
200 with that habit and its new streak.

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30",
    "done": false,
    "streak": 4
  }
}
```

- Sending it twice is fine, and so is undoing a habit that isn't checked off.
- 409 unless that date is today and the habit is due, the same as checking off.
  Load the list again.
- 404 if the habit isn't on your account.

## HT-8 Archive a habit

`PUT /api/habits/:id/archive` takes a habit off the Today list and keeps it,
with its check-offs. `DELETE /api/habits/:id/archive` puts it back. No body.
Both return 200 with the habit as `GET /api/habits` lists it.

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30",
    "archived": true,
    "streak": 4,
    "badges": [7]
  }
}
```

- Sending either one twice is fine.
- Checking off or undoing an archived habit gets a 409, like any habit that
  isn't on today's list.
- 404 if the habit isn't on your account.

## HT-9 Reminders

A habit can have a reminder. Adding and editing take `reminder` along with the
other fields, and every habit the routes send back has one: a time like
`"07:30"`, or `null` when the habit has none.

- `reminder` is a 24 hour time from `"00:00"` to `"23:59"`, which is what
  `<input type="time">` gives. Leave it out, or send `null` or `""`, for no
  reminder. Anything else, like `"7:30"` or `"07:30:00"`, is a 400 with
  `fields.reminder`.
- The time goes by the time zone of the device that saved it, from the
  `Time-Zone` header. Saving the habit on a device in another zone moves the
  reminder to that zone.
- An edit replaces the reminder like the other fields, so leaving it out turns
  it off.

Every minute the server looks for reminders whose time has come, each in its
own time zone. It emails the habit's owner if the habit is due that day and
isn't checked off or archived.

- At most one email a day for each habit, even if the time changes after that
  day's email went out.
- A reminder saved after its time on a day starts the next day, so saving one
  never sends an email straight away.
- If the server was down at the time, the email goes out once it's back, as long
  as it's still that day and the habit still isn't checked off.
- The subject is "Reminder: Gym". The email links to the Today page, and to the
  habit's edit page to turn the reminder off.

The emails go out through Brevo's API, with `BREVO_API_KEY` and `EMAIL_FROM` set
on the server. Without a key, like on a laptop, the server prints each email in
its terminal instead. `server/.env.example` has the details.

## HT-10 Calendar

`GET /api/habits/:id/calendar?month=2026-11` returns one month of a habit, day
by day. Leave out `month` for this month. 200 with the habit as
`GET /api/habits` lists it:

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30",
    "archived": false,
    "streak": 1,
    "badges": [7]
  },
  "month": "2026-11",
  "today": "2026-12-02",
  "previous": null,
  "next": "2026-12",
  "days": [
    { "date": "2026-11-23", "status": "done" },
    { "date": "2026-11-24", "status": "rest" },
    { "date": "2026-11-25", "status": "missed" }
  ]
}
```

- `days` has every date in the month, in order. The example shows three of them.
- `status` is `"done"` (checked off), `"missed"` (due, not checked off, and the
  day is over), `"due"` (today, on the Today list and not checked off yet) or
  `"rest"` (not due). It's `null` before the habit was added, after today, and
  today for an archived habit.
- As with the streak, each day goes by the days the habit had then, and the due
  days a habit spends archived count as missed. A check-off still shows as done
  on a day the habit is no longer due.
- `previous` and `next` are the months for the page's buttons, or `null` when
  there's nothing that way: before the month the habit was added, or after this
  month.
- `today` is the user's date, so the page can mark it.
- 400 if `month` isn't like 2026-11.
- 404 if the habit isn't on your account.

## HT-11 Progress

`GET /api/progress?by=week` returns how each habit is going this week, and
`?by=month` this month. Leave out `by` for the week. 200 with the habits that
aren't archived, oldest first:

```json
{
  "by": "week",
  "start": "2026-11-29",
  "end": "2026-12-05",
  "habits": [
    {
      "id": "h1",
      "name": "Gym",
      "days": [1, 3],
      "category": "Fitness",
      "reminder": "07:30",
      "done": 1,
      "missed": 0,
      "remaining": 1,
      "slipping": false
    },
    {
      "id": "h2",
      "name": "Read",
      "days": [0, 1, 2, 3, 4, 5, 6],
      "category": null,
      "reminder": null,
      "done": 2,
      "missed": 1,
      "remaining": 4,
      "slipping": true
    }
  ]
}
```

- A week runs from Sunday to Saturday, like a row of the calendar. `start` and
  `end` are the first and last day of the week or month, and `by` says which.
- `done` and `missed` count the days the habit's calendar (HT-10) shows as done
  and as missed. So today counts once it's checked off, nothing counts before
  the habit was added, and the due days a habit spent archived count as missed.
- The page shows `done` out of `done + missed`, like "2 of 3 days, 67%".
- `remaining` is how many due days are still to come, today included until it's
  checked off. When `done` and `missed` are both 0, the page says "Nothing yet"
  if `remaining` is more than 0, and "Not due" if it's 0 too.
- `slipping` is true when the share checked off is lower than last week's, or
  last month's. A habit with nothing counted in either one isn't slipping.
- 400 if `by` isn't `week` or `month`.

## HT-12 Categories

A habit can have a category. Adding and editing take `category` along with the
name and days, and every habit the routes send back has one: a string, or `null`
when the habit has none.

- `category` is 1 to 30 characters after trimming. Leave it out, or send `null`
  or `""`, for no category. Anything longer, or anything that isn't a string, is
  a 400 with `fields.category`.
- Capitals don't make a new category. If another of your habits is in "Health",
  a habit sent with "health" goes in "Health" too. If no other habit has it, the
  habit keeps the spelling it was sent with, so editing the only habit in a
  category can change its capitals.
- An edit replaces the category like the other fields, so leaving it out takes
  the habit out of its category.

`GET /api/categories` returns 200 with the categories your habits are in, each
once, A to Z. Archived habits count, since they can be restored. A category is
gone from the list once no habit has it.

```json
{ "categories": ["Fitness", "Health"] }
```

The add and edit pages suggest these under the Category box. The Habits page
groups habits by category, A to Z, with "No category" last.

## HT-13 Badges

A habit earns a badge when its streak (HT-5) reaches 7, and another one at 30.
Every habit as `GET /api/habits` lists it has `badges`: the streaks it has
earned, smallest first, like `[7]` or `[7, 30]`, and `[]` before the first one.
So the habit list, archiving and restoring, and the calendar all send it.

- The streak counts the way HT-5 says: days the habit isn't due are skipped,
  and each day goes by the days the habit had then.
- A badge stays once it's earned, after the streak ends and while the habit is
  archived. Reaching 7 again later doesn't earn another one.
- Undoing the check-off that earned a badge takes the badge back, since the
  streak never got there. Only today can be undone, so a badge earned on an
  earlier day stays.

Checking off (HT-4) also sends `earned`: 7 or 30 when that check-off earned the
badge, `null` when it didn't. The Today page uses it to say "Gym reached a 7 day
streak" right away.

```json
{
  "habit": {
    "id": "h1",
    "name": "Gym",
    "days": [1, 3],
    "category": "Fitness",
    "reminder": "07:30",
    "done": true,
    "streak": 7,
    "earned": 7
  }
}
```

- A second tap on a habit that's already checked off gets `null`, so the page
  doesn't say it twice.
- Undoing (HT-7) doesn't send `earned` or `badges`.

## HT-14 Share with a friend

Sharing makes a link to your habits that works without logging in: `/shared/`
and a token. The token is 32 random characters, so nobody can guess it, and
nothing in it comes from your email or your habits. The Habits page builds the
link from its own address, so it's right online and on a laptop.

`GET /api/share` returns 200 with your token while sharing is on, or `null`
while it's off:

```json
{ "token": "9fQe2xTbL0aWm4sKc7RyVd1uZ8pHnJ3o" }
```

- `PUT /api/share` turns sharing on and returns the token the same way. While
  it's on already, it sends back the same token, so the link doesn't change.
- `DELETE /api/share` turns it off and returns `{ "token": null }`. The link
  stops working for good, and turning sharing on again makes a new one.
- All three need you to be logged in.

`GET /api/shared/:token` is what the link's page calls, logged in or not. It
returns 200 with this month of every habit that isn't archived, oldest first:

```json
{
  "month": "2026-12",
  "today": "2026-12-02",
  "habits": [
    {
      "name": "Gym",
      "days": [1, 3],
      "streak": 1,
      "calendar": [
        { "date": "2026-12-01", "status": "rest" },
        { "date": "2026-12-02", "status": "due" }
      ]
    }
  ]
}
```

- Only what the page shows: no ids, email, categories, reminders or badges.
  There's no route to change anything through the link.
- `calendar` has every date in the month, with the statuses HT-10 uses. The
  example shows two of them.
- `month` and `today` go by the time zone of whoever opens the link, like every
  other date.
- 404 if no account is sharing with that token, which is what an old link gets
  once sharing is turned off.

## HT-15 Reset a forgotten password

"Forgot your password?" on the log in page opens `/forgot-password`, which asks
for the email. The email it sends links to `/reset-password/` and a token, and
that page asks for the new password. All three routes work without logging in.

`POST /api/password-reset` asks for a link:

```json
{ "email": "sam@example.com" }
```

204 whether or not the email has an account, so nobody can use the page to find
out who has one. When it has one, the server emails it the link.

- The email is checked, trimmed and lower cased like at sign up, with the same
  400 and `fields.email`.
- The link works once, for an hour. Its token is 32 random characters, and the
  server keeps only a hash of it.
- If an account already has three links that still work, asking again sends
  nothing, so the page can't be used to flood someone's inbox. The answer is
  still 204. A link whose email Brevo turned down is deleted, so it doesn't
  count. One whose email timed out stays, since it may still have gone out.

`GET /api/password-reset/:token` is the first thing the link's page asks, so a
dead link says so before anyone types a password. 200 with the account's email:

```json
{ "email": "sam@example.com" }
```

`POST /api/password-reset/:token` saves the new password:

```json
{ "password": "battery staple" }
```

200 with the same `user` as logging in, and that browser is now logged in.

- The password needs at least 8 characters, with the same 400 and
  `fields.password` as sign up. The link still works after a 400.
- The old password stops working, and every other browser logged in to the
  account is logged out.
- The link can't be used again, and neither can any other link the account was
  sent.

Both routes with a token answer 404 for a link that has expired, was used or
never existed:

```json
{ "error": "This link has expired or was already used." }
```

The page shows that with a link to `/forgot-password` to ask for a new one.

The emails go out through Brevo like the reminders (HT-9). Without a key, like
on a laptop, the server prints each one in its terminal, so you can open the
link from there.

## Answers from Jesse

Answered December 12. The routes already follow all seven, so nothing changes
in the API.

1. When does a day end? At midnight where the user is. At 12:30 AM Tuesday an
   every day habit counts for Tuesday, and a Monday habit can't be checked off
   any more.
2. Can you check off a day that has passed, or one the habit isn't due? No to
   both. Fixing a day you forgot can be its own story later if people ask for it.
3. What happens when you travel? The day follows the time zone of the device
   you're on.
4. When you edit a habit's days, when do the new ones start? Today.
5. Can HT-4 be accepted without the streak? No. The streak is built now, and our
   stakeholders asked for it to be the first thing on the Today page, so HT-4
   shows each habit's streak.
6. What is the password rule? At least 8 characters and nothing else, for now.
   NIST now asks for 15 when a password is the only way to log in, so we may
   raise it before the app goes online.
7. Does a habit that isn't checked off yet today end its streak? No, not until
   the day is over.

The smaller defaults are fine too: signing up logs you in, you stay logged in
for 30 days without opening the app, a habit name is up to 60 characters and two
habits can share one, and the Today and Habits pages list habits oldest first.
