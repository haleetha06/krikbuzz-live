# Krikbuzz Live

A phone-first live match centre for **simulated** cricket matches. Every match, team and player is invented.

So far: a demo match that never stops, with a new ball every 2.5 seconds sent to every connected fan, and accounts with fan and admin roles. The scoreboard screens come next.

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
| `npm run test:unit` | Checks the cricket rules, the simulator and the replay logic |
| `npm run test:contract` | Calls the API and the live feed and checks each answer (needs the database) |
| `npm run test:clients` | Connects 50 fans and fails if any ball is missed, repeated, out of order or over 1 second late |
| `npm run build` | Builds the web app into `web/dist` |

## Folders

| Folder | Holds |
| --- | --- |
| `server/src` | The API server. It also serves the built web app. |
| `server/src/auth` | Passwords, login tokens and role checks |
| `server/src/chat` | The chat limit and moderation: a word list first, then Gemini if there is a key |
| `server/src/engine` | Cricket scoring rules, with no database or network |
| `server/src/sim` | Makes up the matches and plays a ball every 2.5 seconds |
| `server/src/realtime` | Sends balls to fans and replays the ones they missed |
| `server/migrations` | Database changes as plain SQL, run once each in name order |
| `web/src` | The React app |
| `shared` | Types used by both the server and the web app |
| `tests` | Automated tests |

## API so far

| Endpoint | Answer |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` | 201 `{"token","user"}`. 400 if something is missing, 409 if the email is taken. |
| `POST /api/auth/login` `{email,password}` | `{"token","user"}`. 401 if wrong, 429 after 10 wrong passwords in 15 minutes. |
| `GET /api/matches` | `{"matches":[...]}`, each with its newest ball and score |
| `GET /api/matches/:id/balls?since=<seq>` | `{"balls":[...]}`, every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Every ball after `seq`, then each new ball as it happens |
| `GET /api/matches/:id/chat` | `{"messages":[...]}`, the newest 50, oldest first. No login needed. |
| `POST /api/matches/:id/chat` `{text}` | 201 `{"message"}`. 400 if empty or over 300 characters, 401 without a token, 422 if abusive, 429 after 5 messages in 10 seconds. |
| `POST /api/matches/:id/simulate` `{balls}` | Admin only. Plays 1 to 36 balls at once. 401 without a token, 403 for a fan. |

Send the token as `Authorization: Bearer <token>`. Everyone who signs up is a fan. The only admin is the account in the server's `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings.

New chat messages reach every connected fan on the same WebSocket, as `{"type":"chat","message":{...}}`. Missed chat is not replayed, so the app loads the newest 50 again after it reconnects.

**Known limit:** a new fan who connects to the WebSocket with `since=0` gets the newest 1,000 balls (about 40 minutes), because sending the whole history to everyone who opens the app would be slow. A `history` message sent first says `"truncated": true` when this happens. Any other `since` gets every ball after it, and the API returns the full history for `since=0`.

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
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your choice. Use a long password that you use nowhere else. |

The server refuses to start with a database on another machine unless it has the certificate. It makes the connection encrypted and proves the database is the real one.
