# League app: Setup Guide

This gets your league app online. It takes about 20 minutes, and you only do it once.
You'll use two free websites:

- **GitHub** stores the app's files.
- **Netlify** puts the app on the internet and stores your league's data.

---

## Part 1 — Put the files on GitHub

1. Unzip the app folder on your computer. You should see:
   `public`, `netlify`, `netlify.toml`, `package.json`, `package-lock.json`, `SETUP-GUIDE.md`
2. Go to **github.com** and create a free account (or sign in).
3. Click the **+** in the top-right corner → **New repository**.
4. Name it `mga-league`. Choose **Private**. Click **Create repository**.
5. On the next page, click the link **"uploading an existing file"**.
6. Select everything **inside** the app folder (the items above) and drag them onto the page.
   Drag the items themselves, not the folder they are in. Folders are uploaded with everything inside them.
7. Wait until all files finish uploading, then click the green **Commit changes** button.

✅ Check: your repository page should list `public`, `netlify`, `netlify.toml`, `package.json`, `package-lock.json` and `SETUP-GUIDE.md`.

---

## Part 2 — Choose two secret values

Write these down somewhere safe (a password manager is ideal). You'll paste them into Netlify in Part 3.

| Name | What it is | Example |
|---|---|---|
| `SESSION_SECRET` | A long random password that protects everyone's logins. At least 32 characters. Nobody ever types it; just make it long and random. | `k8Qz2vLw9Rt4Xp7Nb1Hs6Yc3Fm5Jd0Ga` |
| `SETUP_CODE` | A password you'll type **once**, to create your Commissioner account. | `FairwaysAndGreens26` |

Don't reuse the examples. Make up your own.

---

## Part 3 — Put the app online with Netlify

1. Go to **netlify.com** → **Sign up** → choose **Sign up with GitHub**. Approve the request.
2. Click **Add new project** (or **Add new site**) → **Import an existing project** → **GitHub**.
3. If asked, allow Netlify to access your GitHub. Pick the `mga-league` repository.
4. On the settings screen, **don't change the build settings.** The app already tells Netlify what to do.
5. On the same screen, click **Add environment variables** (you may need to click **Show advanced** first).
   Add the two values from Part 2:
   - Key `SESSION_SECRET` → your long random value
   - Key `SETUP_CODE` → your setup code
6. Click **Deploy**. Wait 1 to 2 minutes until it says **Published**.
7. Click the link Netlify shows (it ends in `.netlify.app`). That's your league's website.

**Optional, a nicer address:** go to **Project configuration → Change project name** and pick something like `mga-league`. Your address becomes `mga-league.netlify.app`.

**Missed step 5?** Go to **Project configuration → Environment variables**, add the two values, then go to **Deploys → Trigger deploy → Deploy project**.

---

## Part 4 — Create your Commissioner account

1. Open your website. It opens on **First-time setup**.
2. Enter the league's name, your name, your team's name, the League Year (e.g. `2027`), a PIN (4 to 6 numbers) and your `SETUP_CODE`.
3. Click **Create the league**. You're now signed in as League Commissioner and land on **League setup**.
4. **League setup** is a checklist with seven steps. A green tick means a step is done; the number on the League setup button counts the steps not started yet. Work down the list:
   1. **League and course**: the league name, and the par and stroke index (SI) for each of the 9 holes from your course's scorecard. Click **These are right: save** even if the numbers already match.
   2. **Who's returning**: not needed in your first year.
   3. **Teams and captains**: add each team, then open it and pick its **Captain**.
   4. **Players**: add players one at a time (**+ Add a player**), or many at once with **Add several at once**: paste lines like `Walt Owens, Fore Play, 9, 555-0190` (name, team, starting handicap, phone, email) or upload a spreadsheet saved as CSV (**Download a template** shows the layout). Click **Check the list**; team names that don't quite match are flagged with a suggested fix. Then click **Add**.
   5. **Invites**: see Part 5.
   6. **Schedule**: the schedule maker. Pick the first league night, the format, the first tee time, minutes between tee times, how many times every team plays every other team, and any nights to skip (holidays, course events). Check the preview, then click **Make the schedule**.
   7. **Playoffs**: how many teams make the playoffs.

On a computer, League setup shows the steps down the left-hand side.

💡 **Tip:** make one other trusted person a Commissioner too (open them under Players and choose **Commissioner** as their Role). If you ever forget your own PIN, they can reset it for you.

---

## Part 5 — Invite your league

Open **League setup → Invites**.

1. The big **join code** is what people type once, when they set up their account. You can change it under **Change the join code**; people who already have an account are not affected.
2. **Share the link** sends the website link from your phone; **Copy a message** copies a ready-made message to paste into an email or text to the whole league.
3. **Not signed up yet** lists everyone without an account. Each person has their own link (**Copy link**, or **Text** / **Email** when you have their number or address). Their link fills in their name and the join code, so all they do is choose a PIN.
4. **Print slips** prints a sign-up slip for each person not signed up yet, to hand out on the first night.
5. Anyone can **view** the league without signing in. To sign in, people tap **Sign in**, find their name and type their PIN. People signing in for the first time see **First time** next to their name and are taken to **Set up your account**. Phones stay signed in for 6 months.

---

## Who can do what

| | Player | Captain | Commissioner |
|---|---|---|---|
| View everything (no sign-in needed) | ✅ | ✅ | ✅ |
| Enter and correct scores, set pairs, record forfeits | ✅ | ✅ | ✅ |
| Answer for the outing; edit name, phone, email | own | own team | everyone |
| Edit starting handicaps | ❌ | own team | everyone |
| Add weeks and matchups, set tee times and formats | ❌ | ✅ | ✅ |
| Delete weeks, teams or players | ❌ | ❌ | ✅ |
| Add teams and players, choose captains, change roles, reset PINs | ❌ | ❌ | ✅ |
| Make the schedule, change the course, League Years, playoffs | ❌ | ❌ | ✅ |
| League setup: join code, invites, backups, Recently deleted | ❌ | ❌ | ✅ |

Players change their own name, phone and email in **My account** (tap your initials at the top right).

---

## Before the first night: checklist

- [ ] Every step in **League setup** has a green tick (Invites can still be filling up)
- [ ] Tee times checked on the **Schedule** screen
- [ ] Invites sent: the link, or personal links, or printed slips
- [ ] At least two people have set up accounts and tried entering a score on a phone
- [ ] A backup downloaded (**League setup → Backup and Recently deleted → Download a backup**)

## On league night

1. Open **This week**. Your match is at the top; tap **Enter scores**. (Or open **Scores** and pick the match.)
2. If the pairs are not set, tap **Suggest pairs** (matches players up by handicap, giving a turn to whoever has played the fewest pairs) or **Choose pairs**.
3. Scores go in **hole by hole**: each player's box starts at par; tap **−** or **+** to change it, or tap the number to enter par. **Next: Hole 2** moves on. Who's winning is shown under the scores. Prefer the whole card at once? Switch to **Whole card**.
4. "Saved ✓" at the top means it reached the server.
5. If a team doesn't show up, use **Record a forfeit**.
6. **Standings** updates straight away for everyone. The dashed line shows the playoff cut.

---

## Starting next year's league

When the season is over, open **League setup** and choose **Start League Year 2028** (or whichever year is next). It walks you through five steps:

1. Name the year, the first league night, and whether to keep the **same teams**.
2. **Who's returning**: untick anyone who isn't coming back. Everyone's handicap now becomes their starting handicap.
3. Teams and captains, 4. Players (add the new ones), 5. Schedule.

The new year is **private until you're ready**: nobody else sees it, and the current year stays exactly as it is. Players on the new list can already set up their accounts with their invite links; they can sign in once you switch. When everything is ready, click **Switch everyone to 2028** on League setup. The old year stays under **League setup → League Years**, where you can look back at it or switch back.

---

## Good to know

- **Every change is saved immediately**, one hole at a time. Several people can enter scores at once without getting in each other's way. Forms such as a player's details have a **Save** button instead.
- **Deleted something by mistake?** Commissioner: **League setup → Backup and Recently deleted → Restore**. Items stay there for 30 days.
- **Forgotten PIN:** the Commissioner opens **Players and teams → Players**, taps the person and clicks **Reset PIN**. They then set up their account again with their invite link or the join code.
- **5 wrong PINs** in a row locks that account for 15 minutes.
- **Backups:** the server keeps the last 200 saves on its own. Download a backup file before the season and after the last night anyway. League setup shows when you last downloaded one on that device.
- **Bigger text, light or dark:** each person can choose in **My account** (or under Sign in): Normal, Larger or Largest text, and Light, Dark or Match my phone.

---

## Updating the app later

When you get a new version of the app:

1. In GitHub, open your `mga-league` repository.
2. Click **Add file → Upload files**, drag in the new `public` and `netlify` folders (and `package.json` and `package-lock.json` if they came with the update), and click **Commit changes**.
3. Netlify notices automatically and updates the site in about a minute. **Your league data is not affected.**

---

## If something goes wrong

| You see | What to do |
|---|---|
| "Server not configured: SESSION_SECRET…" or "SETUP_CODE…" | A value from Part 2 is missing or too short. Fix it in **Environment variables**, then **Trigger deploy**. |
| "Could not reach the league server" | Wait a minute and refresh. If it persists, check **Deploys** in Netlify for a failed deploy. |
| "Wrong setup code" | Type the `SETUP_CODE` exactly as saved in Netlify (capitals matter). |
| "Wrong join code" | The member should ask the Commissioner for the current code, or use their personal invite link (League setup → Invites). Capitals don't matter for the join code. |
| "Too many attempts from this connection" | More than 30 sign-in attempts in an hour from one place (for example the clubhouse Wi-Fi). Wait an hour. |
| Page shows "Page not found" | In GitHub, check that `public`, `netlify`, `netlify.toml` and `package.json` sit at the top level of the repository, not inside another folder. |
| A red message stays at the top of the page | Read it; it says what was not saved and why. Click Dismiss, then redo that one change. |
