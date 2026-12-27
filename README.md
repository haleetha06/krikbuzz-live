# Krikbuzz Live

A phone-first live match centre for **simulated** cricket matches. Every match, team and player is invented.

A demo match never stops: a new ball every 2.5 seconds reaches every connected fan, with a line of commentary. Fans can predict the next over, climb a live leaderboard, talk in a moderated chat and "Ask the match".

They can also make private chat rooms, back a team and share a win card, turn on match sounds, and open the last scorecard with no network. A demo ad shows how the score can stay visible while an ad plays.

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
| `npm run try:commentary` | Asks Gemini for about 34 lines and 4 innings summaries, and shows which ones pass our checks. Sends two requests. Needs `GEMINI_API_KEY`, no database. |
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
| `web/src/tabs` | Predict, Leaders, Chat with its rooms, and Ask |
| `web/src/team` | The fan's favourite team: picking it, and the celebrations and kind words |
| `web/src/opening` | The opening: a bat hits the ball at the screen, which cracks |
| `web/src/sound` | The match sounds and the button that turns them on |
| `web/src/account` | Sign-up, log-in and who is logged in |
| `web/src/ad` | The demo ad and the small live score under it |
| `shared` | Types used by both the server and the web app |
| `tests` | Automated tests |

## API

| Endpoint | Answer |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` | 201 `{"token","user"}`. 400 if something is missing, 409 if the email is taken. |
| `POST /api/auth/login` `{email,password}` | `{"token","user"}`. 401 if wrong, 429 after 10 wrong passwords in 15 minutes. |
| `GET /api/auth/email` | `{"canSend","isConfirmed"}`: whether the app can offer the emails below, and whether yours is confirmed (null without a login). |
| `POST /api/auth/forgot` `{email}` | 202 `{"sent":true}`, the same whether or not the account exists. 429 after 10 in an hour, 503 if emails can't be sent. |
| `POST /api/auth/reset` `{token,password}` | `{"changed":true}` with the token from that email. 400 if it is old or was used. |
| `POST /api/auth/confirm/send` | 202 `{"sent":true}`. Emails you a link that confirms your address. Needs a login. |
| `POST /api/auth/confirm` `{token}` | `{"confirmed":true}` with the token from that email. |
| `GET /api/matches` | `{"matches":[...]}`, each with its newest ball and score |
| `GET /api/matches/:id/balls?since=<seq>` | `{"balls":[...]}`, every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Every ball after `seq`, then each new ball as it happens |
| `POST /api/matches/:id/ask` `{question}` | `{"answer","answered","ballSeq"}`. `answered` is false when the match data can't answer. Needs a login. 429 after 30 questions in a minute. |
| `GET /api/matches/:id/chat` | `{"messages":[...]}`, the newest 50, oldest first. No login needed. |
| `POST /api/matches/:id/chat` `{text}` | 201 `{"message"}`. 400 if empty or over 300 characters, 401 without a token, 422 if abusive, 429 after 5 messages in 10 seconds. |
| `DELETE /api/matches/:id/chat/:messageId` | For the fan who wrote it, or an admin. `{"deleted":<id>}`, and the message is gone for everyone. 401 without a token, 403 for another fan's message, 404 if there is no such message. |
| `GET /api/rooms` | `{"rooms":[{"id","name","code","team","members"}]}`, the rooms you are in. This and every room address below needs a login. |
| `POST /api/rooms` `{name}` | 201 `{"room"}` with its new code. 422 for an abusive name, 409 if you are in 20 rooms, 429 after 5 new rooms in 10 minutes. |
| `POST /api/rooms/join` `{code}` or `{team}` | `{"room"}`. 404 if no room has the code, 409 if you are in 20 rooms, 429 after 10 tries in a minute. |
| `POST /api/rooms/:id/leave` | `{"left":true}` |
| `GET` and `POST /api/rooms/:id/chat` | The same as the match chat, but 403 for anyone who is not a member. |
| `DELETE /api/rooms/:id/chat/:messageId` | Only for the fan who wrote it. `{"deleted":<id>}`. 403 for anyone who is not a member, 404 if you have no such message there. |
| `POST /api/matches/:id/predictions` `{innings,over,bucket}` | 201 `{"prediction"}`. `bucket` is `0-5`, `6-10` or `11+`. 409 if the over has started or you already predicted it. Needs a login. |
| `GET /api/matches/:id/predictions` | `{"predictions":[...]}`, your own newest 20. Needs a login. |
| `GET /api/matches/:id/leaderboard` | `{"leaderboard":[{"rank","userId","name","points"}]}`, best first, up to 500. Send a token to get your own row too if you are further down. |
| `POST /api/matches/:id/simulate` `{balls}` | Admin only. Plays 1 to 36 balls at once. 401 without a token, 403 for a fan. |

Send the token as `Authorization: Bearer <token>`. Everyone who signs up is a fan. The only admin is the account in the server's `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings.

New chat messages reach every connected fan on the same WebSocket, as `{"type":"chat","message":{...}}`. Missed chat is not replayed, so the app loads the newest 50 again after it reconnects.

**A fan can take back their own message,** in the chat for everyone and in rooms. Delete is under it, asks first, and takes the message off everyone's screen.

**When a bad message gets through,** the admin logs in to the app and taps Delete under it in the Everyone chat. The server checks the role, deletes the message for good, and sends `{"type":"chat-deleted","matchId","id"}` to every connected fan, so it leaves their screens at once. This does not cover rooms, because the admin is not a member and cannot read them.

**Known limit:** a new fan who connects to the WebSocket with `since=0` gets the newest 1,000 balls (about 40 minutes), because sending the whole history to everyone who opens the app would be slow. A `history` message sent first says `"truncated": true` when this happens. Any other `since` gets every ball after it, and the API returns the full history for `since=0`.

## Chat rooms

Beside the chat for everyone, a fan can make a room and share its 6-character code, join a friend's room with a code, or join the room for fans of their team. They can leave at any time, and the code still works for coming back. The others then see "Ravi left the room", also if they open the room later.

- **Only members can read or write.** The server checks it on every request. To get new messages live, the app sends `{"type":"watch-room","roomId","token"}` on the WebSocket it already has, and gets `{"type":"room-chat","message":{...}}`. A connection that never asks gets nothing about rooms.
- **The same moderation** as the public chat. The limit of 5 messages in 10 seconds counts both together. Room names are checked with the word list only.

**Known limits:** anyone with the code can join, and there is no way to remove a member. New members can read the room's newest 50 messages. The app does not show which rooms have unread messages. Anyone can join a team's room, because the team is a choice, not something we can check.

## Logging in

- **A failed log-in** keeps what was typed and offers to sign up with the same email. Signing up with an email that is taken offers to log in instead.
- The password can be shown, and is hidden again before it is sent.
- Logging in or out in one tab does the same in the others.
- **"Forgot password?" appears only when the server has an email sender**, which is an optional setting. Without one, the window doesn't offer it, and everything else works.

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
| They win | "Hurray!", and a win card: a picture of the team with the trophy, both scores and their best players. The fan can share it to any app or save it. It stays for 10 overs of the next match, or until it is closed. |
| They lose or tie | A result card with their own top scorer and best bowler. It stays for 3 overs. |

- **The score never waits.** The message comes from the ball that is already on screen, with no request to the server. Confetti is drawn behind the score and keeps to the sides. The next ball ends any celebration. The result card pushes the feed down and does not cover it.
- **Every name and number comes from the balls** (`team/mood.ts`), not from AI. If the app doesn't have every ball of an innings, it names no best player.
- **The win card is drawn on the fan's phone** (`team/winPicture.ts`), with no AI image, photo or upload. That code loads only after a win, and draws a second after the winning ball. Share opens the phone's own share menu, and only shows where the browser can share pictures. Save works everywhere. On an iPhone, it first shows the picture big and says to press and hold it, because a download there does not go to the photos. The card says that the match is simulated, because the picture travels without the app.
- **If a fan's team is not playing**, the app asks which side to back for that match only.
- **To change the look**, edit `team/team.css`. It holds the team colours and what each mood looks like.

**Known limit:** the team is saved in the browser, not in the account, so a fan picks it again on another phone.

## Match sounds

The speaker button at the top turns on the sound of a ground: a quiet crowd, the bat, the stumps, and a crowd that takes the side of the fan's team. It cheers their six and their wickets, groans when they lose one, and roars when they win. With no team picked, it cheers every big moment.

- **Real recordings, not generated.** The crowd was recorded in the stands at a Twenty20 match, and the bat in a practice net. The stumps are wooden sticks thrown together, because we found no free recording of real stumps. All of them are CC0, and [CREDITS.md](web/public/sounds/CREDITS.md) lists who recorded each one.
- **Off until the fan taps the button**, on every visit. The only other sound is the short one in [the opening](#the-opening).
- **During the demo ad, only the ad is heard:** tea being poured, also a real recording. The crowd and the bat go silent, and come back when the ad ends. With the sound off, the ad is silent too.
- **The score never waits.** The files, about 470 KB together, are downloaded only after that tap. If they don't load or play, the match goes on without them.
- **Sounds never pile up.** A new crowd reaction fades out the last one, balls missed while away are silent, and so is a hidden page.

## The opening

The app opens on a full screen that says "Tap to start". Then a bat far away hits the green ball, which flies at the fan and cracks the screen from the inside, in 1.4 seconds. After it comes the log-in window, or the match for a fan who is logged in.

- **It has its own sound:** the bat, the glass and the crowd, mixed from real recordings. Browsers block sound until the first tap, and that is why the opening asks for one. It is silent for a fan who last turned the match sounds off.
- **The match doesn't wait for it.** It loads and goes live under the opening. The opening does cover the score, once per visit. The sound engine starts only on the tap, because starting it earlier delayed the first ball by about 30 ms.
- **Nobody is locked out.** Without a tap it goes on by itself after 4 seconds, a second tap skips it, and closing the log-in window shows the match. It doesn't play for a fan whose phone asks for less motion or who came from a link in an email. It never covers an ad's score: `/?ad` skips the opening, and the log-in window doesn't open over an ad.

## How the AI is kept honest

The AI is Google's Gemini, on its free tier. Without a `GEMINI_API_KEY` the app still works, using lines and keywords of our own.

**Ask the match.** The AI never writes an answer or a number. It only picks a topic from a fixed list, such as "top scorer", or "cannot answer" (`ai/ask.ts`). Our code then finds the player, over or innings in the question, adds up the stored balls and writes the sentence (`ai/topics.ts`). If the AI is off or fails, keywords pick the topic. The worst the AI can do is pick the wrong topic, and every answer says what its numbers are.

**Commentary.** The demo replays 8 simulated matches, so each ball needs only one line, ever. A background job sends Gemini 20 balls at a time, ahead of the match, with only the names and what happened. `ai/lineCheck.ts` then refuses a line that has another number, an unknown name, a different result, a shot or a place, or the bowler on a bye or a run out, and the ball keeps a line made by code. Good lines are kept in the database and in memory, so a ball never waits for the AI. Each ball carries its line as `commentary: {"text","source"}`, where `source` is `ai` or `template`. The instructions are in `ai/commentaryPrompt.ts`. Raising their version number has every line written again, and each ball keeps its older line until a new one passes the check.

**Innings summary.** The ball that ends an innings also carries `inningsSummary: {"text","highlights","source"}`, with 3 highlights. Our code works out the facts and writes them as sentences (`ai/summary.ts`). The AI may only reword the score and the highlights, with the same numbers and names in the same order, or our own sentences are used. It is never given the result: who won is always written by our code.

**Known limits.** The commentary check looks at words, not meaning. It would miss a line that swaps the batter and the bowler. For the first minutes after the key is added, some balls still have a template line.

## Where AI was used

AI did a lot of the work on this project. This section says what it did, what was decided by a person, and how the AI's work was checked.

| Part | Decided or done by a person | Done by AI |
| --- | --- | --- |
| User research | Asking 10 friends about Cricbuzz, and searching Reddit and other social media for what fans like, what irritates them and what they wish for | Perplexity, Gemini and ChatGPT helped with the research. It is a small sample, so it is a hint and not proof. |
| Plan | The priorities (user experience and speed first), a budget of $0, and approving the plan | AI shaped the ideas, the research and the brief into a product and technical plan. Claude suggested the tech stack, the data model, the reconnect design and the AI guardrails. |
| Features | Most of the ideas, such as celebrating with a fan's team, the win card to share, chat rooms with codes, the ball animations, the opening that cracks the screen, and keeping the score visible during an ad | Claude worked out the details and built them |
| Look | References from Dribbble, Behance, GitHub projects and real cricket apps, and turning down versions | Claude designed and built the screens from them |
| Code, tests and documents | Asking for each part, choosing skills (extra instructions) for the AI to use, and deciding what was merged | Claude wrote them, as pull requests |
| Testing | Trying the app by hand. This found Tamil swear words getting through the chat, and led to a better log-in. Also the idea of having separate AI agents each use the app as a different cricket fan. | Claude wrote the automated tests and the 50-fan test. Six AI fans ran on 27 Dec. The two serious problems and four of the small ones they found are fixed (PR 28). They are simulated feedback, not real users. |
| Review | Reviewing the pull requests, and asking for automatic checks on every change | A second Claude Code reviewed the pull requests too. Claude suggested the automatic checks and set up the ones in this repo. |
| Going online | Creating the accounts, entering the secrets, running the 50-fan test on the live link, and having UptimeRobot check the app every 5 minutes | Claude wrote the Render file and the instructions |

The commits are in the repository owner's name. Claude wrote the code in them.

### The owner's ideas, checks and change requests

The organisers' brief set the required features. These came on top of it, from the person who owns this repo. Claude built them.

**Ideas**

- **Chat rooms with a code** to share with friends, leaving a room, and rooms for fans of the same team (PR 21).
- **The win card:** a picture to share in any app when a fan's team wins (PR 19).
- **Celebrating with a fan's team**, and kind words when it loses (PR 16).
- **The ball animations** behind the score.
- **Keeping the score under an ad.** Friends said that ads come at the important moments. Ads pay for an app, so the idea was to keep the ad and show a small live scorecard below it (PR 22).
- **Sounds from real recordings**, because generated ones would sound odd (PR 20).
- **Testing with AI fans:** separate agents with different personalities, each working alone so that the test is fair.

**Checks, and what changed after them**

| What the owner did or noticed | What changed |
| --- | --- |
| Tried Tamil swear words in the live chat, and they got through | The word list and Gemini's instructions now cover Tamil (PR 18) |
| Logged in with an account that didn't exist, and found the message confusing. Asked for a login like real apps have. | An offer to sign up with the same email, a way to show the password, and "Forgot password?" once an email sender is set up (PRs 25 and 26) |
| Asked that only the ad is heard during an ad | The crowd and bat go silent until it ends (PR 29) |
| Saw that nobody is told when someone leaves a room | "Ravi left the room" now shows in the chat (PR 29) |
| Asked for a way to delete a message | Fans can delete their own (PR 29) |
| Read the AI fans' findings and asked for all the proposed fixes | "The last 5 overs" is answered for those overs, with the run rate, big text fits the screen, and four smaller fixes (PRs 28 and 30) |
| Listened to the match sounds before they were merged | Approved as they were |
| Turned the network off and on while using the live app | Nothing. The owner's screenshots show it reconnecting, then "You missed 4 balls" and "You missed 14 balls". |

**How changes got in.** Nothing was merged without the owner's go-ahead. The owner had a second AI review the pull requests, and set a rule for its optional suggestions: "decide each one now: do it, or say why not".

**Asked for, but not built yet:** ads at set intervals, a better place for the demo ad button, user profiles, leaderboards by room, friends, team or country, voice chat, and light and dark modes. There wasn't time to build and test them safely before the deadline.

### Where AI got it wrong

- **A broken promise in the API.** The brief says `since` returns every ball after it. Claude's first version stopped at the newest 10,000 when `since` was 0. The review caught it, and the limit was removed before merging.
- **Reconnecting fans could delay the live ball.** Replays shared database connections with the match. The review caught it, and the match now has its own connection.
- **A repeated ball.** When a new copy of the server took over, a fan could get the same ball twice. A test of that handover found it.
- **Correct log-ins counted as wrong ones.** Many log-ins to one account at the same moment could be refused. The review caught it, and now only wrong passwords count.
- **Tamil abuse got through the chat.** The word list and Gemini's instructions covered only English, Hindi and Hinglish. Trying Tamil swear words by hand in the live chat showed the gap, and both now cover Tamil.
- **Then the Tamil word list went too far.** The first versions also blocked friendly messages, such as "ookka paduthunga" (encourage them) and "theru naaye" about a street dog. The review caught it, and it was fixed before merging.
- **Commentary that copied our hints.** In a trial, about a third of Gemini's lines opened with words from our own instructions, such as "What happened is". Each ball now comes with the exact words to start with.

The writer and the main reviewer are both Claude, so they can miss the same things. That is why the automated tests and the 50-fan test on the live link matter.

### AI inside the app

Google's Gemini writes commentary lines, rewords the innings summary, picks the topic of a question in "Ask the match", and judges whether a chat message is abusive. The app also works without it.

A spoken question uses the browser's own speech recognition, which is Google's in Chrome. The app doesn't control it, so the fan checks the words before sending.

AI is not used for the score, the order of the balls, prediction points, the leaderboard, log-in, the win card, the match sounds, or any statistic a fan sees. [How the AI is kept honest](#how-the-ai-is-kept-honest) explains the checks.

## The screens

- **The look** is a cricket ground at night. The score stands between floodlights drawn in code, with no pictures to download. Lime means a boundary or the main action, and red means a wicket. A lit board under the score shows runs by over, and flashes up a four, a six or a wicket.
- **Every ball is acted out** behind the score, by a small batter drawn in code: a six flies over the lights, a four runs along the grass, and the bails fly when the stumps are broken. The score and the feed change first and never wait for it. A new ball restarts the scene, so balls that arrive together don't queue up. Nothing moves if the phone asks for less motion.
- **The score loads first**, then the last 300 balls, then the live connection. Predict, Leaders, Chat and Ask load when they are opened.
- **Losing the network:** the last score stays, with "Reconnecting…" beside it. The app reconnects with the last `seq` it has. The server sends every missed ball, and the app shows them all at once with a summary, such as "You missed 7 balls: 12 runs, 1 wicket". Eight seconds without a message also counts as lost, because a phone is not told when its signal goes. After more than an hour in the background, the app opens the current match fresh instead.
- **Opening with no network:** the app can be installed from the browser's menu, and it opens offline after one visit. It then shows the last scorecard saved on the phone, marked "Offline" with the time of its last ball, and goes live by itself when the network returns. [ARCHITECTURE.md](ARCHITECTURE.md#opening-the-app-with-no-network) explains how.
- **A question can be spoken.** The microphone button in Ask uses the browser's own speech recognition, which costs nothing. It only fills in the text box, because names are easy to mishear, so the fan checks the words before sending. The API gets text as before, never sound. The browser may send the sound to its maker, and the screen says so. A browser without speech recognition shows no button.
- **Screen readers** hear boundaries, wickets and the end of each over. Reading out every ball would never let them finish.

Libraries used on the screens: [Radix Tabs](https://www.radix-ui.com/primitives) (tabs that work with a keyboard) and [Sonner](https://github.com/emilkowalski/sonner) (short messages), both MIT, and the [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed) typeface by The Barlow Project Authors, under the Open Font License.

## An ad that never costs a ball

Ads pay for a match centre, but fans lose the score when one covers the screen. Here the ad keeps a small live scorecard under it: the score, the overs, what is needed, the last six balls, the newest line of commentary, and the same lime or red flash for a boundary or a wicket.

- **See it now:** press "See a demo ad" under the newest over, or open the app with `/?ad` at the end of the address.
- **When it shows:** once in a match, 2 seconds after the first innings ends, and only to a fan on the Live tab, so it never interrupts a prediction, a chat message or a question. A laptop always has one of those open beside the feed, so there it plays only when asked for. It can be closed at once, and closes itself after 15 seconds.
- **No ball is missed.** The ad is drawn on top of the match, which keeps its connection and receives every ball behind it. `tests/screens/ad.spec.ts` checks the small score on every ball during an ad, and then that all of them are in the feed.
- **It is only a demonstration.** The brand is invented, and the ad is drawn in code. There is no ad network and no tracking.
- **Nothing else is lost.** A prediction's result that comes in during the ad is shown as soon as the ad has gone.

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
| `EMAIL_SCRIPT_URL`, `EMAIL_SCRIPT_SECRET` | Optional. See below. |

**Emails for "Forgot password?"** come from a Gmail account through a small Google Apps Script, because Render's free plan blocks email ports. It is free, for up to 100 emails a day. Everyone who gets one sees that address.

1. On [script.google.com](https://script.google.com), make a project with the code in `server/email-script/Code.gs`.
2. Make a secret with `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`. Save it under **Project Settings > Script Properties** as `SECRET`.
3. **Deploy > New deployment > Web app**, with **Execute as: Me** and **Who has access: Anyone**.
4. Give Render the web app's URL and the same secret. Without them the app doesn't offer these emails, and everything else works.

**Known limit:** the app offers to confirm an email but never requires it, so an unconfirmed address may not be the fan's own.

The server refuses to start with a database on another machine unless it has the certificate. It makes the connection encrypted and proves the database is the real one.
