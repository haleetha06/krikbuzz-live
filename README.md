# Krikbuzz Live

A phone-first live match centre for **simulated** cricket matches. Every match, team and player is invented.

A demo match never stops: a new ball every 2.5 seconds reaches every connected fan, with a line of commentary. Fans can predict the next over, climb a live leaderboard, talk in a moderated chat and "Ask the match".

**Live app:** https://krikbuzz-live-s80p.onrender.com

[ARCHITECTURE.md](ARCHITECTURE.md) explains how it works, what would break first with 100,000 fans, and what has and has not been measured. [Where AI was used](#where-ai-was-used) says what AI did in this project.

## Run it on your computer

You need Node 24 and a Postgres database.

```sh
npm ci
cp .env.example .env     # then set DATABASE_URL and JWT_SECRET in .env
npm run migrate
npm run build
npm start                # http://localhost:3000
```

While changing code, run `npm run dev:server` and `npm run dev:web` in two terminals. Both reload when you save.

## Commands

| Command | What it does |
| --- | --- |
| `npm run migrate` | Creates or updates the database tables |
| `npm run typecheck` | Checks the types in the server, tests and web app |
| `npm run lint` | Looks for likely mistakes |
| `npm run test:unit` | Checks the cricket and prediction rules, the simulator and the replay logic |
| `npm run test:contract` | Calls the API and the live feed and checks each answer (needs the database) |
| `npm run test:clients` | Connects 50 fans and fails if any ball is missed, repeated, out of order or over 1 second late |
| `npm run test:screens` | Opens the built app in a browser at phone size: layout, lost network, opening offline, keyboard, accessibility (needs the database, `npm run build`, and once `npx playwright install chromium`) |
| `npm run build` | Builds the web app into `web/dist` |

## Folders

| Folder | Holds |
| --- | --- |
| `server/src` | The API server. It also serves the built web app. |
| `server/src/ai` | The Gemini client, commentary and its checks, and "Ask the match" |
| `server/src/auth` | Passwords, login tokens and role checks |
| `server/src/chat` | The chat limit and moderation: a word list first, then Gemini if there is a key |
| `server/src/engine` | Cricket scoring rules, with no database or network |
| `server/src/sim` | Makes up the matches and plays a ball every 2.5 seconds |
| `server/src/realtime` | Sends balls to fans and replays the ones they missed |
| `server/migrations` | Database changes as plain SQL, run once each in name order |
| `web/src/match` | The scoreboard, the ball feed, and the connection that keeps them live |
| `web/src/tabs` | Predict, Leaders, Chat and Ask |
| `web/src/team` | The fan's favourite team: picking it, and the celebrations and kind words |
| `web/src/account` | Sign-up, log-in and who is logged in |
| `shared` | Types used by both the server and the web app |
| `tests` | Automated tests |

## API

| Endpoint | Answer |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` | 201 `{"token","user"}`. 400 if something is missing, 409 if the email is taken. |
| `POST /api/auth/login` `{email,password}` | `{"token","user"}`. 401 if wrong, 429 after 10 wrong passwords in 15 minutes. |
| `GET /api/matches` | `{"matches":[...]}`, each with its newest ball and score |
| `GET /api/matches/:id/balls?since=<seq>` | `{"balls":[...]}`, every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Every ball after `seq`, then each new ball as it happens |
| `POST /api/matches/:id/ask` `{question}` | `{"answer","answered","ballSeq"}`. `answered` is false when the match data can't answer. Needs a login. 429 after 30 questions in a minute. |
| `GET /api/matches/:id/chat` | `{"messages":[...]}`, the newest 50, oldest first. No login needed. |
| `POST /api/matches/:id/chat` `{text}` | 201 `{"message"}`. 400 if empty or over 300 characters, 401 without a token, 422 if abusive, 429 after 5 messages in 10 seconds. |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | 201 `{"prediction"}`. `bucket` is `0-5`, `6-10` or `11+`. 409 if the over has started or you already predicted it. Needs a login. |
| `GET /api/matches/:id/predictions` | `{"predictions":[...]}`, your own newest 20. Needs a login. |
| `GET /api/matches/:id/leaderboard` | `{"leaderboard":[{"rank","userId","name","points"}]}`, best first, up to 500. Send a token to get your own row too if you are further down. |
| `POST /api/matches/:id/simulate` `{balls}` | Admin only. Plays 1 to 36 balls at once. 401 without a token, 403 for a fan. |

Send the token as `Authorization: Bearer <token>`. Everyone who signs up is a fan. The only admin is the account in the server's `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings.

New chat messages reach every connected fan on the same WebSocket, as `{"type":"chat","message":{...}}`. Missed chat is not replayed, so the app loads the newest 50 again after it reconnects.

**Known limit:** a new fan who connects to the WebSocket with `since=0` gets the newest 1,000 balls (about 40 minutes), because sending the whole history to everyone who opens the app would be slow. A `history` message sent first says `"truncated": true` when this happens. Any other `since` gets every ball after it, and the API returns the full history for `since=0`.

## Predictions

- A fan picks how many runs an over will bring, extras included. Any later over of the match is open until its first ball.
- The right bucket earns 10 points and the one next to it 3. If an innings ends in the middle of an over, that over is scored on the runs it had. Predictions for overs that are never bowled become `void`.
- **Locking:** saving a prediction and playing a ball both lock the same row in the `matches` table. A prediction is either saved before the over's first ball or refused.
- **One per over:** the table's primary key allows one row per fan per over, so two requests at once still save only one.
- **Scoring** happens in the same transaction that saves the last ball of the over. After it, a `leaderboard` message with the best 50 fans goes to everyone on the WebSocket.
- Points add up across all the demo's matches. A tie goes to the fan who got there first.

**Known limit:** the first over of each new match can't be predicted, because `{innings, over}` can only name overs of the match being played.

- **Streaks:** the Predict tab counts how many of a fan's newest picks were exactly right in a row. The bucket next to it earns 3 points but ends the streak, because always picking `6-10` would otherwise never lose. Streaks earn no extra points. The app counts them from the fan's newest 20 picks, so 20 is the most it shows.

## Your team, your mood

A fan can pick a favourite team, with or without an account. The app then takes that team's side:

| Moment | For its fans |
| --- | --- |
| Their six, or a wicket they take | Confetti and floodlights in the team's colour, and a line such as "What a hit, Neel Samudra!" |
| Their four | The team's colour and a short cheer |
| They lose a wicket, or are hit for a boundary | The lights soften: "Deep breath. 6 wickets still in hand." |
| They win or lose | A result card with their own top scorer and best bowler. It stays for 3 overs of the next match, or until it is closed. |

- **The score never waits.** The message comes from the ball that is already on screen, with no request to the server. Confetti is drawn behind the score and keeps to the sides. The next ball ends any celebration. The result card pushes the feed down and does not cover it.
- **Every name and number comes from the balls** (`team/mood.ts`), not from AI. If the app doesn't have every ball of an innings, it names no best player.
- **If a fan's team is not playing**, the app asks which side to back for that match only.
- **To change the look**, edit `team/team.css`. It holds the team colours and what each mood looks like.

**Known limit:** the team is saved in the browser, not in the account, so a fan picks it again on another phone.

## How the AI is kept honest

The AI is Google's Gemini, on its free tier. Without a `GEMINI_API_KEY` the app still works, using lines and keywords of our own.

**Ask the match.** The AI never writes an answer or a number. It only picks a topic from a fixed list, such as "top scorer", or "cannot answer" (`ai/ask.ts`). Our code then finds the player, over or innings in the question, adds up the stored balls and writes the sentence (`ai/topics.ts`). If the AI is off or fails, keywords pick the topic. The worst the AI can do is pick the wrong topic, and every answer says what its numbers are.

**Commentary.** The demo replays 8 simulated matches, so each ball needs only one line, ever. A background job sends Gemini 10 balls at a time, ahead of the match, with only the names and what happened. `ai/lineCheck.ts` then refuses a line that has another number, an unknown name, a different result, a shot or a place, and the ball keeps a line made by code. Good lines are kept in the database and in memory, so a ball never waits for the AI. Each ball carries its line as `commentary: {"text","source"}`, where `source` is `ai` or `template`.

**Known limits.** The commentary check looks at words, not meaning. It would miss a line that swaps the batter and the bowler. For the first minutes after the key is added, some balls still have a template line.

## Where AI was used

AI did a lot of the work on this project. This section says what it did, what people decided, and how its work was checked.

| Part | What people did | What AI did |
| --- | --- | --- |
| Plan | Set the priorities (user experience and speed first) and a budget of $0, and approved the plan | Claude wrote the plan and suggested the tech stack, the data model, the reconnect design and the AI guardrails |
| User research | Brought notes and a research report on what fans say about cricket apps | Claude opened some of its sources and suggested small features from it. The evidence is a few individual reviews, so it is a hint and not proof. |
| Code, tests and documents | Asked for each part, and decided what was merged | Claude wrote them, as pull requests |
| Look and features | Brought the design references, and the idea of celebrating with a fan's team and comforting them | Claude designed and built the screens |
| Checks on pull requests | Asked for automatic checks on every change | Claude suggested which ones, and wrote the ones in this repo |
| Review | Had a second Claude Code, on a personal computer, review the pull requests, and sent its findings back to be fixed | The second Claude reviewed most of the pull requests, not all of them |
| Going online | Created the accounts and entered the secrets | Claude wrote the Render file, the 50-fan test and the instructions |

The commits are in the repository owner's name. Claude wrote the code in them.

### Where AI got it wrong

- **A broken promise in the API.** The brief says `since` returns every ball after it. Claude's first version stopped at the newest 10,000 when `since` was 0. The review caught it, and the limit was removed before merging.
- **Reconnecting fans could delay the live ball.** Replays shared database connections with the match. The review caught it, and the match now has its own connection.
- **A repeated ball.** When a new copy of the server took over, a fan could get the same ball twice. A test of that handover found it.
- **Correct log-ins counted as wrong ones.** Many log-ins to one account at the same moment could be refused. The review caught it, and now only wrong passwords count.

The writer and the main reviewer are both Claude, so they can miss the same things. That is why the automated tests and the 50-fan test on the live link matter.

### AI inside the app

Google's Gemini writes commentary lines, rewords the innings summary, picks the topic of a question in "Ask the match", and judges whether a chat message is abusive. The app also works without it.

AI is not used for the score, the order of the balls, prediction points, the leaderboard, log-in, or any statistic a fan sees. Our code does all of that. [How the AI is kept honest](#how-the-ai-is-kept-honest) explains the checks.

## The screens

- **The look** is a cricket ground at night. The score stands between floodlights drawn in code, with no pictures to download. Lime means a boundary or the main action, and red means a wicket. A lit board under the score shows runs by over, and flashes up a four, a six or a wicket.
- **Every ball is acted out** behind the score, by a small batter drawn in code: a six flies over the lights, a four runs along the grass, and the bails fly when the stumps are broken. The score and the feed change first and never wait for it. A new ball restarts the scene, so balls that arrive together don't queue up. Nothing moves if the phone asks for less motion.
- **The score loads first**, then the last 300 balls, then the live connection. Predict, Leaders, Chat and Ask load when they are opened.
- **Losing the network:** the last score stays, with "Reconnecting…" beside it. The app reconnects with the last `seq` it has. The server sends every missed ball, and the app shows them all at once with a summary, such as "You missed 7 balls: 12 runs, 1 wicket". Eight seconds without a message also counts as lost, because a phone is not told when its signal goes. After more than an hour in the background, the app opens the current match fresh instead.
- **Opening with no network:** the app can be installed from the browser's menu, and it opens offline after one visit. It then shows the last scorecard saved on the phone, marked "Offline" with the time of its last ball, and goes live by itself when the network returns. [ARCHITECTURE.md](ARCHITECTURE.md#opening-the-app-with-no-network) explains how.
- **A question can be spoken.** The microphone button in Ask uses the browser's own speech recognition, which costs nothing. It only fills in the text box, because names are easy to mishear, so the fan checks the words before sending. The API gets text as before, never sound. The browser may send the sound to its maker, and the screen says so. A browser without speech recognition shows no button.
- **Screen readers** hear boundaries, wickets and the end of each over. Reading out every ball would never let them finish.

Libraries used on the screens: [Radix Tabs](https://www.radix-ui.com/primitives) (tabs that work with a keyboard) and [Sonner](https://github.com/emilkowalski/sonner) (short messages), both MIT, and the [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed) typeface by The Barlow Project Authors, under the Open Font License.

## Speed test

```sh
npm run test:clients                                  # starts its own server
LIVE_URL=https://example.com npm run test:clients     # tests a live link
```

In PowerShell, set the address first with `$env:LIVE_URL = 'https://example.com'`.

## Put it online

`render.yaml` describes the free Render service. Render asks for these values, which are kept there and never in this repo. It makes up `JWT_SECRET` by itself.

| Value | What to enter |
| --- | --- |
| `DATABASE_URL` | On Supabase, **Connect > Session pooler**. It ends in port `5432`. |
| `DATABASE_CA_CERT` | On Supabase, **Database Settings > SSL Configuration**. Download the certificate, open it in a text editor, and copy everything, including the `BEGIN` and `END` lines. |
| `GEMINI_API_KEY` | Optional. A free key from [Google AI Studio](https://aistudio.google.com/apikey), in a project with no billing. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your choice. Use a long password that you use nowhere else. |

The server refuses to start with a database on another machine unless it has the certificate. It makes the connection encrypted and proves the database is the real one.
