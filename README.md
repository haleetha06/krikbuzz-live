# Krikbuzz Live

A phone-first live match centre for **simulated** cricket matches. Every match, team and player is invented.

This is the skeleton: one server, one database and one page that talk to each other. The live ball feed comes next.

## Run it on your computer

You need Node 24 and a Postgres database.

```sh
npm ci
cp .env.example .env     # then set DATABASE_URL in .env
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
| `npm run test:contract` | Calls the API over HTTP and checks each answer (needs the database) |
| `npm run build` | Builds the web app into `web/dist` |

## Folders

| Folder | Holds |
| --- | --- |
| `server/src` | The API server. It also serves the built web app. |
| `server/migrations` | Database changes as plain SQL, run once each in name order |
| `web/src` | The React app |
| `shared` | Types used by both the server and the web app |
| `tests` | Automated tests |

## API so far

| Endpoint | Answer |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `GET /api/matches` | `{"matches":[{"id":"demo", ...}]}` |
