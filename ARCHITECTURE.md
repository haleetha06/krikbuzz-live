# How Krikbuzz Live works

One Node.js server does everything: it plays the match, stores it, sends it to fans, answers the API and serves the web app. Postgres is the only other part it needs. Gemini is optional.

```mermaid
flowchart LR
  loop["Match loop<br>one ball every 2.5 s"] -->|1. save| db[("Postgres")]
  loop -->|2. send| hub["WebSocket hub<br>last 1,000 balls in memory"]
  hub -->|balls, chat, leaderboard| app["Fan's phone<br>React app"]
  app -->|log in, predict, chat, ask| api["REST API"]
  api --> db
  api -->|chat messages| hub
  api -->|"Is this abuse? Which topic?"| ai["Gemini<br>optional"]
  writer["Commentary writer<br>in the background"] --> ai
  writer --> db
```

## The life of a ball

1. `sim/loop.ts` asks for the next ball every 2.5 seconds. The brief allows 3, so there is room for small delays.
2. `db/balls.ts` opens a database transaction and locks the match's row. It saves the ball with the next `seq`. If the ball ends an over, it also scores the predictions. Either all of this is saved or none of it.
3. Only then does `realtime/hub.ts` send the ball to every connected fan. The message is turned into text once, not once per fan.

A fan can therefore never see a ball that was not saved.

**Where the balls come from.** `sim/generator.ts` makes 8 complete T20 matches, 1,910 balls in all, and stores them once. The demo plays them in shuffled order, forever. Each ball played is one short row: its `seq`, the time, and which stored ball it was. `run` counts the matches played, so over 5 of one match is not confused with over 5 of the next.

**The score** follows the rules in `engine/score.ts`. A wide or no-ball adds runs but does not count towards the over. The run rate is worked out from legal balls, because 3.2 overs means 3 and a third.

## How a reconnecting fan gets missed balls

Every ball has a `seq`, a number that goes up by 1 and never starts again. The app remembers the last one it has.

1. The app opens `/ws?matchId=demo&since=1042`, meaning "I have everything up to 1042".
2. The server first sends a `history` message, which says how far the match has got.
3. It then sends every ball after 1042, in order. The last 1,000 balls, about 40 minutes, come from memory. Older ones come from Postgres, 1,000 at a time.
4. **Sending the last missed balls and adding the fan to the live list happen in one step that never pauses.** Node runs one piece of code at a time, so no new ball can slip in between. That is why nothing is lost, repeated or out of order (`connect` in `realtime/hub.ts`).

The app checks as well (`web/src/match/connection.ts`):

- It ignores a `seq` it already has. If a number is missing, it reconnects from the last good ball.
- It treats 8 seconds of silence as a lost connection, because a phone is not told when its signal goes.
- It waits longer after each failed try, with a random part, so that fans who lost the same network do not all return at the same moment.

**When the server is replaced during a deploy,** two copies can run together for a moment. A Postgres advisory lock lets only one of them play balls. The old copy closes its connections, and the fans reconnect to the new one with their last `seq`.

*This broke once.* A fan could reach the new copy knowing a ball that it had not read yet, and then receive that ball twice. The hub now remembers the last `seq` each fan arrived with, and skips anything up to it.

**Limits**

- A new fan who connects with `since=0` gets the newest 1,000 balls over the WebSocket, and the `history` message says `truncated: true`. `GET /api/matches/:id/balls?since=0` returns everything.
- Only balls are replayed. Chat sent while a fan is catching up reaches them, but chat from before they connected does not. After a reconnect the app loads the chat and leaderboard again.
- After more than an hour in the background, the app opens the current match fresh.

## Starting, stopping and sleeping

- **Render's free plan puts the app to sleep** after 15 minutes without visitors, and no balls are played while it sleeps. The first visitor would wait about a minute. An outside monitor (UptimeRobot) opens `/api/health` every 5 minutes, which keeps it awake.
- **Starting waits for the database.** If the database refuses the first tries, the app keeps trying for about a minute instead of stopping.
- **Database changes run first, in one transaction.** If one file fails, none of them are kept, and the log names the file. Two copies cannot run them together: the second waits up to 60 seconds, then stops with a message and is started again.
- **A lost database connection** is written to the log. The match carries on with a new one.
- **A connection can also be lost without either side being told.** Postgres then keeps the old connection, and the match lock with it, so no copy can play a ball while `/api/health` still says ok. On 27 Dec 2026 the live match stopped for 28 minutes. We have not proven that this was the cause, but cutting the connection in a local test stopped the match in the same way. Now, if no ball is played for 6 seconds, the server ends the connection that holds the lock. In the same test the match was back after 20 seconds, most of it waiting to be sure that the connection was dead.

## Opening the app with no network

Two separate parts, so that an old score can never pass for a live one:

- **The app** is kept by a service worker (`web/src/sw.js`), a script that the browser runs beside the page. It keeps the built page, scripts, styles and font, and nothing from the API. The page is fetched from the server first, and the kept copy is used only if that fails, so a fan who is online always gets the newest version after a deploy. The other files have a name that changes with their content, so a kept copy is never out of date.
- **The scorecard** is saved in the browser's storage when the fan closes or leaves the app (`savedScorecard.ts`), not on every ball. It holds only the balls of the current match, and nothing about the fan. The app reads it only when the match fails to load, marks it "Offline" with the time of its last ball, and tries again every 5 to 10 seconds.

`vite.config.ts` writes the list of files into the service worker at each build. A new build therefore changes the script, which is how the browser notices it. The new version takes over once every tab with the old one is closed.

**Limits:** the first visit needs a network. If the phone has a signal but no data gets through, the browser waits for its own timeout before the saved page opens. If the phone switches off suddenly, the newest balls may not have been saved.

## Predictions

- **Locking.** Saving a prediction and playing a ball both lock the same row in `matches`, so one waits for the other. A prediction is saved before the over's first ball or refused with 409. There is no moment in between.
- **One per over.** The table's primary key is match, run, innings, over and fan. Two requests at once still save only one, because the database refuses the second.
- **Scoring** happens in the transaction that saves the last ball of the over, and only touches `pending` predictions. A crash cannot leave an over unscored, and nobody can be paid twice.
- The rules are in `shared/predictions.ts`. The app and the server run the same code.

## Accounts

- Passwords are stored as scrypt hashes, each with its own random salt. They are hashed one at a time, so a rush of log-ins cannot take the processor away from the live feed.
- A login token holds only the user's id and a version number. The server reads the role from the database on every request, so changing the token cannot make someone an admin.
- Ten wrong passwords for one email block it for 15 minutes. Only wrong ones count, so logging in often never blocks anyone. The cost is that a stranger who knows an email can block its owner for a while.
- A failed log-in says "Wrong email or password" whether or not the account exists, and takes as long either way. The app then offers to sign up with the same email. Sign-up does have to say when an email is taken, so this slows down guessing who has an account but cannot stop it.
- **Forgot password** emails a link with 32 random bytes. The database keeps only its SHA-256 hash. The link works once, for 30 minutes, and setting the new password ends every earlier login by raising the account's version number. The answer to "forgot password" goes out before the server looks for the account, so neither its words nor its timing say whether one exists. The token comes after a `#`, which browsers never send to a server, so it is in no log.
- Emails go over HTTPS to a Google Apps Script in our own account (`auth/mailer.ts`). If one fails, the app stops offering emails for 10 minutes. The limits are 3 an hour for one inbox and 10 for one address, kept in memory.
- **Confirming an email** is offered after logging in, and never blocks anything. It is sent only when the fan asks, because made-up addresses would use up the 100 emails a day.
- We kept our own login code because the API's shape is fixed and Supabase's built-in emails reach only the project's own team.
- One address can send 6,000 requests a minute. Fans can share the address of one of Render's proxies, so the server counts by the fan's own address, which Cloudflare puts in the `CF-Connecting-IP` header.
- The app keeps the token in the browser's `localStorage`. A script injected into the page could read it, so the app never inserts text from fans as HTML. An `HttpOnly` cookie would hide it from scripts, but the API has to accept a Bearer token.
- Sign-up always creates a fan. The one admin comes from the server's settings.

## Chat

A message goes through four steps, cheapest first: a word list in English, Hindi and Tamil, in both scripts; the limit of 5 messages in 10 seconds; the Gemini check; and then saving and sending. A message blocked as abuse gets 422 and is never stored.

If Gemini fails or takes over 2.5 seconds, the message is allowed, because the word list has already passed it. This keeps chat working without AI. The cost is that abuse with no listed word gets through while the AI is down.

For that case the admin can delete a message from the match chat, and any fan can delete their own. The match hub tells every connected fan to take it off the screen. A fan who was offline at that moment missed the notice, so after a reconnect the app shows the newest 50 from the server in place of its old list, instead of adding to it. In a room only the writer can delete, because more than that would mean letting the admin read private rooms.

**Rooms** go through the same code (`chat/messageCheck.ts`), so there is one set of rules. What differs is who may read:

- The server looks up the membership in the database for every read and every message. The message is saved by a statement that only works for a member, so someone who leaves during the Gemini check cannot still post.
- `/ws` stays open to guests, as the brief asks. To get a room's messages, a fan sends their login token on that connection, and `realtime/roomHub.ts` checks the membership before it adds them. The token is in a message, not in the address, because addresses end up in logs. When the token expires, that connection gets no more room messages.
- The fan is listed as "not ready" before that check and removed when they leave. So leaving during the check cannot end with them still listening.
- When a fan leaves, the same statement that ends their membership saves a "left the room" note among the room's messages. So there is never one without the other, and members who were away see it too.
- The match hub, which sends the balls, knows nothing about rooms.
- A code is one of 387 million, and a fan can try 10 a minute.

## How the AI is stopped from inventing stats

A rule in a prompt is only a request, so the code never relies on one.

**Ask the match: the AI never writes an answer.** It picks one topic from a fixed list, such as "top scorer", or "cannot answer" (`ai/ask.ts`). Our code adds up the stored balls and writes the sentence, including every number (`ai/topics.ts`). The worst the AI can do is pick the wrong topic. The numbers are then still true, and the answer says what they are. Questions such as "who will win?" are refused before the AI is asked.

**Commentary: the AI writes, and the code checks every line.**

- Gemini is given only the names and what happened. It never sees the score, so it cannot misquote it.
- `ai/lineCheck.ts` refuses a line that has a digit, names someone who was not on that ball, claims a different result, or mentions something the data does not hold, such as the shot or where the ball went.
- A refused ball keeps a line put together by our own code. Each line says whether it came from `ai` or a `template`.
- A ball whose new line is refused twice keeps the line it had. The log says how many balls that is.
- The first lines were correct but flat, such as "plays a no run". Version 2 of the instructions (`ai/commentaryPrompt.ts`) gives natural words and an example for each result. A trial with the real Gemini then showed two more problems. It copied our hints for how to open a line ("What happened is", "The bowler"), so each ball now comes with the exact words to start with. It also added details such as "hits it high", so the check now refuses more words of that kind. Saved lines have a version, so older ones stay in use until a new one passes.
- Lines are written in the background, ahead of the match, and saved. A ball reads its line from memory and never waits for the AI.

**Innings summary: the AI only rewords our sentences.** Our code works out the result, the top scorer, the best bowler and the biggest over, and writes them as sentences (`ai/summary.ts`). The AI may make them livelier, except the result: our checks look at words, not meaning, so a swapped winner could pass. The AI is never given that sentence, and our code always writes it. A reworded sentence must have the same numbers and names in the same order, or our own sentences are used. If a summary request fails, commentary carries on. It travels on the ball that ends the innings, so a fan who missed it gets it in the replay.

**A fan's text is sent as data, apart from the instructions.** If someone writes "ignore your rules", the reply can still only be one of the listed topics, or a number for how likely abuse is.

**Where AI is not used:** the score, the order of the balls, prediction points, the leaderboard, log-in, and every statistic a fan sees.

**Without a key** everything still works, using template lines, the word list and keywords.

**Limit:** the commentary check looks at words, not meaning. It would miss a line that swaps the batter and the bowler.

## What breaks first at 100,000 fans

**Sending breaks first.** One Node process sends every message to every fan, one by one. This is worked out from message sizes, not measured:

| Message | Size | For 100,000 fans |
| --- | --- | --- |
| A ball, every 2.5 s | about 0.5 KB | about 50 MB each time, or 20 MB every second |
| The top 50 leaderboard, after each over | about 5 KB | about 500 MB at once |
| Chat | small | If 1 fan in 100 writes once a minute, that is 17 messages a second, or 1.7 million sends a second |

Chat grows fastest, because more fans means both more messages and more people to send each one to.

**Next to break:**

1. **Everyone reconnecting at once** after a network drop. Each fan needs a replay, and the app loads the chat again from Postgres.
2. **Predictions just before an over.** They are saved one at a time, so 100,000 will not fit in the 15 seconds that an over takes.
3. **Log-ins.** Passwords are hashed one at a time, and more than 200 waiting get a 503.

Storing balls does not break. It is one row every 2.5 seconds, however many fans there are.

**The fix, in order:**

1. Run many hub servers behind a load balancer. One process plays the match and publishes each ball to Redis, and every hub passes it on to its own fans.
2. Keep the recent balls in Redis, so any hub can replay them. The limits on chat and log-in attempts must move there too, because today each process counts only its own.
3. Send chat in batches, show each fan only a sample when it is very busy, and send the leaderboard only to fans who have it open.
4. Save predictions many at a time, still checking the lock.

None of this is built. The free plan covers only one server that is always on.

## The data

| Table | Holds |
| --- | --- |
| `matches` | One row per match: its newest `seq`, run and ball. This is the row that balls and predictions lock. |
| `script_balls` | Every ball of the 8 simulated matches, in full |
| `balls` | Every ball played: `seq`, time, and which script ball it was |
| `users` | Email, name, password hash, role, login version, and when the email was confirmed |
| `email_links` | Hashes of the emailed links that have not been used |
| `predictions` | One row per fan per over. The `leaderboard` view adds up the points. |
| `chat_messages` | Messages that passed the checks |
| `rooms`, `room_members`, `room_messages` | Chat rooms, who is in them, and their messages that passed the checks |
| `commentary` | AI lines that passed the checks |
| `innings_summaries` | AI summaries that passed the checks |

Every ball is kept. In a local test, 1.3 million rows, about 37 days of play, took 124 MB.

## Choices

| Chosen | Instead of | Why |
| --- | --- | --- |
| Postgres | MongoDB | Primary keys and transactions enforce "one prediction" and "locked" for us |
| Plain SQL | An ORM | The locking is the hard part, and it should be easy to see |
| `ws` | Socket.IO | The brief asks for a plain WebSocket at `/ws`, and `seq` gives us a replay we can explain |
| One server | Separate services | One free server to run, and one place to look when something breaks |
| Stored matches, replayed | New balls every time | Each commentary line is written once, which fits a free AI quota. A regular viewer could learn a match. |
| React and Vite | Next.js | Our own server already serves the app, so a second server framework adds nothing |

## What has been measured, and what has not

**Measured on a development machine, 26 Dec 2026**

- 50 fans on one server for 30 seconds, 10 of them dropping for 6 seconds: every fan got every ball, in order. The slowest live ball took 74 ms. The test and the server ran on the same machine, so this leaves out the internet.
- The unit, contract and browser tests pass. The browser tests cover a lost network and an automatic accessibility check.

**Measured on the live link, 27 Dec 2026, 7:25 PM IST, at pull request 24 (`b648090`)**

- 50 fans on one cloud machine in the United States, for about 30 seconds, 10 of them dropping for 6 seconds: every fan got every ball, in order. Half of the 622 deliveries took 127 ms or less, and the slowest took 338 ms. The limit is 1 second. Chat, predictions and AI were online, but the 50 fans only watched.
- The newest 6,501 balls, about 4.5 hours of play, had no missing `seq`. The longest gap between two balls was 2.9 seconds, with several deploys in that time.
- Every one of those balls had a line from the real Gemini that passed our checks, and so did all 55 innings summaries.

**Measured on the live link, 26 Dec 2026, with only the ball feed and login online**

- 50 fans on one PC in India, connected to the free Render server for about 30 seconds, 10 of them dropping for 6 seconds: every fan got every ball, in order. Half of the 621 deliveries took 44 ms or less, and the slowest took 127 ms. The limit is 1 second.

**Not measured yet**

- **Gemini as a judge, at scale.** The automated tests use a pretend Gemini. In one small trial the real one judged 20 of 20 chat messages correctly, which is too few to know how often it is wrong. How often it picks the right topic in "Ask the match" has not been measured.
- **Busy fans.** The 50-fan test only watches the match. It does not chat, predict or ask.
- **Emails for a forgotten password.** The tests use a pretend sender. No real email has been sent yet.
- **More than 50 fans.** The section on 100,000 fans is arithmetic, not a test.
- **Real phones.** Screens were checked in a desktop browser at phone size.
