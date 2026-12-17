# MGA golf league app

A 9-hole golf league manager: teams and players, schedule, hole-by-hole scoring, handicaps, standings, playoffs and the year-end outing, with a League setup checklist for the Commissioner.
Static front end plus one Netlify Function, with league data in Netlify Blobs. Members sign in with their name and a PIN; the Commissioner and the site owner manage sign-ins and PINs in the app.

Setting it up for a league: see [SETUP-GUIDE.md](SETUP-GUIDE.md).

## Layout

| Path | What it is |
|---|---|
| `public/index.html`, `public/css/app.css` | Page shell and styles (light by default, dark on request) |
| `public/js/rules.js` | The league's rules: handicaps, match scoring, standings, schedule, bracket. Pure functions. |
| `public/js/ops.js` | Every change as an operation, the permission matrix, validation, migration. Shared by browser and server. |
| `public/js/api.js`, `core.js`, `app.js`, `ui.js` | Client: server calls, state, navigation, dialogs |
| `public/js/install.js`, `public/sw.js`, `public/icons/` | Home screen app: install help, offline service worker, icons |
| `public/js/views/*.js` | One file per section: `home` (This week), `scorecard` (Scores), `standings`, `schedule`, `handicaps`, `playoffs`, `outing`, `stats`, `roster` (Players and teams, also used inside League setup), `league` (League setup: checklist, new-year steps, invites, schedule maker, tools), `logins` (Sign-ins and PINs, used in League setup and in site owner mode), `account` (sign in, My account, site owner sign-in) |
| `netlify/functions/api.mjs` | The server: sign-in, applying operations with conditional writes, revision history, backup |
| `test/` | Node test suite, including the server function against an in-memory blob store |
| `scripts/dev.mjs`, `scripts/seed.mjs` | Local preview with sample data |

## Developing

```bash
npm install
npm test
```

```bash
SEED=1 npm run dev
```

Then open http://localhost:8787. With `SEED=1` a 10-team sample league is created: sign in as "Jim Allen" with PIN 1234 (Commissioner), join code `DEMO`. Without it, the first-time setup code is `demo`. The site owner code is `demo-owner-code`. Data lives in memory and resets on restart.

## Screens and navigation

On a phone the bottom bar has This week, Scores, Standings, Schedule and More; on a computer every section is in the top bar. Each screen inside a section (a team, a player, a week being edited) gets its own browser history entry, so the phone's Back button works and a reload keeps you where you were. Forms with several fields (a player's record, the course, My account) have an explicit Save button and are not redrawn by background updates while you type.

A new League Year starts as a private draft (`draft: true` on the year) that only the Commissioner sees and edits (operations carry `yearId`). Players on the draft's list can claim their account early but can only sign in after the Commissioner switches everyone over.

## Sign-ins

- **Players:** name plus a 4 to 6 digit PIN, stored as a salted hash in the `creds` blob. The token is HMAC-signed with `SESSION_SECRET`, lasts 180 days and carries a version (`tv`); bumping it signs that person out everywhere. 5 wrong PINs lock the account for 15 minutes; 30 attempts per IP per hour.
- **Sign-ins and PINs** (`GET/POST /api/logins`): the Commissioner (or the site owner) sees each person's account, last sign-in, lock and requests, and can set a PIN, unlock, sign out everywhere or remove a PIN. A PIN set by someone else is flagged (`setBy`) until the person chooses their own. Commissioners can't manage their own PIN there.
- **Forgot your PIN?** (`POST /api/pinrequest`) records a request the Commissioner sees in Needs you and the manager.
- **Site owner** (`POST /api/owner`): signs in with `OWNER_CODE` (or `SETUP_CODE` if unset, at least 10 characters) for a 12-hour token kept in `sessionStorage` and sent as `X-Owner-Token`. The owner can do everything above for anyone, and change roles. Changing the code ends owner sign-ins.
- Every sign-in event goes to the `authlog` blob (last 300), shown as Recent activity.

## Home screen app

The site is an installable web app (no app store):

- `GET /api/manifest` builds the web app manifest from the league's settings: `name` is the league name, `short_name` is `settings.shortName` (set in League and course, at most 12 characters) or whole words of the league name that fit (`appName()` in `rules.js`).
- Icons live in `public/icons/`: 192 and 512 PNGs, a 512 maskable icon, a 180 Apple touch icon, and SVG and 32 PNG favicons. The page sets `apple-mobile-web-app-title` and `theme-color` as it renders.
- `public/sw.js` is network first for the app's own files and never touches `/api/`. When online, every file comes fresh, so updates reach everyone straight away. The last copy of each file is kept only so the app opens offline and shows "You're offline". Netlify serves it with `Cache-Control: no-cache` (`netlify.toml`).
- `public/js/install.js` detects iPhone, Android or a computer, uses the browser's `beforeinstallprompt` where there is one, and shows the steps otherwise. It covers the card on This week, the card in My account, and the steps screen (`account` / `install`).

## How saving works

The browser applies each change locally for instant feedback and sends it to the server as a small operation ("set hole 3 for player X in week Y to 5"). The server checks the caller's role, applies the operation to the stored copy, validates the result and writes it back with a conditional write. If someone else saved in between, it reloads and applies again, so two people entering scores at once never overwrite each other. The last 200 saves are kept as revisions; deleted weeks, teams and players sit in Recently deleted for 30 days.
