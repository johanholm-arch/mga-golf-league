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

## Part 2 — Choose your secret values

Write these down somewhere safe (a password manager is ideal). You'll paste them into Netlify in Part 3.

| Name | What it is | Example |
|---|---|---|
| `SESSION_SECRET` | A long random password that protects everyone's logins. At least 32 characters. Nobody ever types it; just make it long and random. | `k8Qz2vLw9Rt4Xp7Nb1Hs6Yc3Fm5Jd0Ga` |
| `SETUP_CODE` | A password you'll type **once**, to create your Commissioner account. | `FairwaysAndGreens26` |
| `OWNER_CODE` | Your **site owner code** (recommended). At least 10 characters. With it you can always get into **Sign-ins and PINs**: set anyone's PIN and choose the Commissioners, even if nobody can sign in. If you leave it out, your `SETUP_CODE` works as the owner code instead. | `BackNineKeys2027` |

Don't reuse the examples. Make up your own.

---

## Part 3 — Put the app online with Netlify

1. Go to **netlify.com** → **Sign up** → choose **Sign up with GitHub**. Approve the request.
2. Click **Add new project** (or **Add new site**) → **Import an existing project** → **GitHub**.
3. If asked, allow Netlify to access your GitHub. Pick the `mga-league` repository.
4. On the settings screen, **don't change the build settings.** The app already tells Netlify what to do.
5. On the same screen, click **Add environment variables** (you may need to click **Show advanced** first).
   Add the values from Part 2:
   - Key `SESSION_SECRET` → your long random value
   - Key `SETUP_CODE` → your setup code
   - Key `OWNER_CODE` → your site owner code
6. Click **Deploy**. Wait 1 to 2 minutes until it says **Published**.
7. Click the link Netlify shows (it ends in `.netlify.app`). That's your league's website.

**Optional, a nicer address:** go to **Project configuration → Change project name** and pick something like `mga-league`. Your address becomes `mga-league.netlify.app`.

**Missed step 5?** Go to **Project configuration → Environment variables**, add the values, then go to **Deploys → Trigger deploy → Deploy project**.

---

## Part 4 — Create your Commissioner account

1. Open your website. It opens on **First-time setup**.
2. Enter the league's name, your name, your team's name, the League Year (e.g. `2027`), a PIN (4 to 6 numbers) and your `SETUP_CODE`.
3. Click **Create the league**. You're now signed in as League Commissioner and land on **League setup**.
4. **League setup** is a checklist with seven steps. A green tick means a step is done; the number on the League setup button counts the steps not started yet. Work down the list:
   1. **League and course**: the league name, the **Name under the app icon** (optional, see [The app on phones](#the-app-on-phones)), and the par and stroke index (SI) for each of the 9 holes from your course's scorecard. Click **These are right: save** even if the numbers already match.
   2. **Who's returning**: not needed in your first year.
   3. **Teams and captains**: add each team, then open it and pick its **Captain**.
   4. **Players**: add players one at a time (**+ Add a player**), or many at once with **Add several at once**: paste lines like `Walt Owens, Fore Play, 9, 555-0190` (name, team, starting handicap, phone, email) or upload a spreadsheet saved as CSV (**Download a template** shows the layout). Click **Check the list**; team names that don't quite match are flagged with a suggested fix. Then click **Add**.
   5. **Invites**: see Part 5.
   6. **Schedule**: the schedule maker. Pick the first league night, the format, the first tee time, minutes between tee times, how many times every team plays every other team, and any nights to skip (holidays, course events). Check the preview, then click **Make the schedule**.
   7. **Playoffs**: how many teams make the playoffs.

On a computer, League setup shows the steps down the left-hand side.

💡 **Tip:** make one other trusted person a Commissioner too (open them under Players and choose **Commissioner** as their Role). If you ever forget your own PIN, they can give you a new one in **League setup → Sign-ins and PINs**. You can also always get back in as the site owner (see [Managing sign-ins and PINs](#managing-sign-ins-and-pins)).

---

## Part 5 — Invite your league

Open **League setup → Invites**.

1. The big **join code** is what people type once, when they set up their account. You can change it under **Change the join code**; people who already have an account are not affected.
2. **Share the link** sends the website link from your phone; **Copy a message** copies a ready-made message to paste into an email or text to the whole league.
3. **Not signed up yet** lists everyone without an account. Each person has their own link (**Copy link**, or **Text** / **Email** when you have their number or address). Their link fills in their name and the join code, so all they do is choose a PIN.
4. **Print slips** prints a sign-up slip for each person not signed up yet, to hand out on the first night. The slips and the ready-made message also tell people how to put the league on their home screen.
5. Anyone can **view** the league without signing in. To sign in, people tap **Sign in**, find their name and type their PIN. People signing in for the first time see **First time** next to their name and are taken to **Set up your account**. Phones stay signed in for 6 months.

---

## The app on phones

There's nothing to download from the App Store or Google Play. Anyone can put the league on their phone's home screen, with its own icon (a flag and a golf ball), and it then opens full screen like any other app.

**Where people find it**

- **This week** shows a **Put the league on your home screen** card on phones. **Show me how** opens the steps; **Not now** hides the card on that phone.
- **My account → Home screen app** is always there, so "Not now" is never final. People who aren't signed in find **Put the league on your home screen** at the bottom of the Sign in screen.
- On Android phones (and on computers with Chrome or Edge) the card says **Add it now**: the phone then asks to confirm, and the person taps **Install**.

**The steps**, also shown in the app with pictures (**Steps for**: iPhone or iPad, Android, Computer):

| iPhone or iPad | Android |
|---|---|
| 1. Tap **Share** (a square with an arrow). In Safari it's at the bottom; if you don't see it, tap **•••** first. In Chrome it's at the top right. | 1. Tap the **⋮** menu at the top right of Chrome (Samsung Internet: **≡** at the bottom right). |
| 2. Scroll down and tap **Add to Home Screen**. | 2. Tap **Add to Home screen** or **Install app**. |
| 3. Leave **Open as Web App** on, then tap **Add**. | 3. Tap **Install** (or **Add**). |
| 4. Open the league from the new icon, and **sign in once more** (iPhones keep the home screen app's sign-in separate from Safari's). | 4. Open the league from the new icon. |

**Good to know**

- It's the same league as the website, with the same scores and sign-in. Updates reach everyone by themselves; nobody updates anything.
- **Name under the app icon:** by default it's the league name, cut to whole words that fit in 12 letters (for example "Monday Night Golf League" becomes "Monday Night"). To choose your own, open **League setup → League and course** and fill in **Name under the app icon**. It applies to icons added after you change it.
- It needs an internet connection. Without one it opens and says **You're offline** with a **Try again** button, rather than showing old scores. It reloads by itself when the connection is back.
- To remove it, press and hold the icon and choose **Remove** or **Uninstall**. The person's account isn't affected.

---

## Tee time reminders

Players can get a message on their phone before they tee off, like a text from the league. There's nothing for you to set up: it works as soon as the site is online.

**What people get**

- **A reminder on league night**, for their own team's tee time. Each person picks when: **1 hour before**, **2 hours before** (the usual choice) or **the morning of league night** (9 AM, or an hour before if they tee off earlier). For example: *"Tee time 4:30 PM. Eagles vs Hackers today. Tap to see your match."* Tapping it opens **This week**.
- **A message when their tee time or the date changes** for a league night in the coming week, for example *"Tee time changed. Eagles vs Hackers: Mon, Jun 29 at 4:30 PM."* Both teams get it; whoever made the change doesn't. People can turn this part off.
- No tee time set, a bye or a forfeit: no reminder.

**How people turn them on**

1. On **This week**, under their tee time, tap **🔔 Remind me before my tee time**. Or open **My account → Tee time reminders → Set up reminders**.
2. The phone asks whether to allow notifications. Tap **Allow**.
3. That's it. **Send a test message** in **My account → Tee time reminders** checks it works. That's also where to change the time or **Turn off on this phone**.

**Good to know**

- **iPhone and iPad:** reminders only work once the league is on the home screen (see [The app on phones](#the-app-on-phones)), and need iOS 16.4 or later. The app explains this when someone with an iPhone taps the button in Safari.
- **Each phone is set up separately.** Turning reminders on on a phone doesn't turn them on for that person's computer or tablet.
- **Times follow each phone's own clock.** Reminders go out every 10 minutes, so one can arrive a few minutes after the time picked. A phone on silent or in a Focus or Do Not Disturb mode may hold it back.
- **Signing out** on a phone stops its reminders. So do **Sign out everywhere**, a new PIN from the Commissioner, and **Sign out on all my other devices** (except on the phone where it was tapped).
- **Who has them:** in **League setup → Sign-ins and PINs**, open a person to see **Tee time reminders: On (1 phone)** or **Off**.
- **Blocked by mistake?** If someone tapped **Don't Allow**, the app shows how to switch notifications back on in the phone's settings.
- Reminders use the free notification services built into Apple, Google, Microsoft and Mozilla browsers. The messages are encrypted, and contain only the tee time and the two team names.

---

## Who can do what

| | Player | Captain | Commissioner |
|---|---|---|---|
| View everything (no sign-in needed) | ✅ | ✅ | ✅ |
| Enter and correct scores, set pairs, record forfeits | ✅ | ✅ | ✅ |
| Tee time reminders on their own phone | ✅ | ✅ | ✅ |
| Answer for the outing; edit name, phone, email | own | own team | everyone |
| Edit starting handicaps | ❌ | own team | everyone |
| Add weeks and matchups, set tee times and formats | ❌ | ✅ | ✅ |
| Delete weeks, teams or players | ❌ | ❌ | ✅ |
| Add teams and players, choose captains, change roles | ❌ | ❌ | ✅ |
| Sign-ins and PINs: set a PIN, unlock, sign someone out, remove a PIN, see who has reminders | ❌ | ❌ | ✅ |
| Make the schedule, change the course, League Years, playoffs | ❌ | ❌ | ✅ |
| League setup: join code, invites, backups, Recently deleted | ❌ | ❌ | ✅ |

Players change their own name, phone and email in **My account** (tap your initials at the top right).

---

## Managing sign-ins and PINs

Everyone signs in with their name and a PIN of 4 to 6 numbers. You manage this in **League setup → Sign-ins and PINs** (Commissioner), or as the site owner (below).

**What you see**

- A count of who has an account, plus **Waiting for help**: people who tapped **Forgot your PIN?** and people locked out after 5 wrong PINs. This week's **Needs you** list and the League setup badge also show the requests.
- Everyone on the list, with **Find a person** and the filters **Everyone**, **No account**, and, when anyone is in them, **Locked** and **PIN given** (people still using a PIN someone else set).
- **Recent activity**: accounts set up, PINs set or changed, unlocks, sign-outs, requests and site owner sign-ins, with the date and time.

**Helping someone (tap their name)**

1. **Set a PIN**: type 4 to 6 numbers or tap **Make one up**, then **Set PIN**. Their old PIN stops working and their phones are signed out. The new PIN is shown once: tell it to them. It also works for someone who never set up an account, so they don't need the join code.
2. **Unlock now**: for someone locked out after 5 wrong PINs, instead of waiting 15 minutes.
3. **Sign out on all devices**: for a lost or shared phone. They keep their PIN.
4. **Remove PIN**: deletes their PIN; they set up their account again with their invite link or the join code.

You can't change your own PIN here; use **My account → Change my PIN**. A player's record under **Players** has a **Sign-in and PIN** button (**Set a PIN for them** if they have no account yet) that opens the same screen.

**What players see**

- **Forgot your PIN? Ask for a new PIN** on the sign-in screen sends you the request.
- After someone else sets their PIN, This week and My account ask them to **choose their own PIN**.
- **My account → Sign out on all my other devices** signs them out everywhere except the phone they are holding.

### Site owner

The site owner is whoever runs the website. You don't need to be on the list of players.

1. Open **Sign in** (or **My account**) and tap **Site owner sign-in** at the bottom.
2. Type your `OWNER_CODE` (or your `SETUP_CODE` if you never added an `OWNER_CODE`) and tap **Sign in as site owner**.
3. You get **Sign-ins and PINs** for everyone, including the Commissioners, plus a **Role** choice on each person to make someone Player, Captain or Commissioner. The league always keeps at least one Commissioner.
4. Tap **Leave site owner mode** when you're done. It also ends when you close the browser, or after 12 hours.

Good to know:

- The owner code must be at least 10 characters. If it's shorter, site owner sign-in stays switched off and says so.
- 5 wrong owner codes lock site owner sign-in for 15 minutes. Every site owner sign-in, and every wrong code, shows in Recent activity.
- To change the owner code, change `OWNER_CODE` in Netlify (**Project configuration → Environment variables**) and redeploy. That ends any site owner sign-in in progress.
- Changing `SESSION_SECRET` signs everyone out on every device. Their PINs still work.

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
- **Forgotten PIN:** the person taps **Forgot your PIN?** on the sign-in screen. The Commissioner gives them a new one in **League setup → Sign-ins and PINs** (see [Managing sign-ins and PINs](#managing-sign-ins-and-pins)).
- **5 wrong PINs** in a row locks that account for 15 minutes. The Commissioner can unlock it sooner in Sign-ins and PINs.
- **Backups:** the server keeps the last 200 saves on its own. Download a backup file before the season and after the last night anyway. League setup shows when you last downloaded one on that device.
- **Tee time reminders:** players turn them on themselves (see [Tee time reminders](#tee-time-reminders)).
- **Bigger text, light or dark:** each person can choose in **My account** (or under Sign in): Normal, Larger or Largest text, and Light, Dark or Match my phone.

---

## Updating the app later

When you get a new version of the app:

1. In GitHub, open your `mga-league` repository.
2. Click **Add file → Upload files**, drag in the new `public` and `netlify` folders (and `package.json` and `package-lock.json` if they came with the update), and click **Commit changes**.
3. Netlify notices automatically and updates the site in about a minute. **Your league data is not affected.** People using the app from their home screen get the new version the next time they open it.

---

## If something goes wrong

| You see | What to do |
|---|---|
| "Server not configured: SESSION_SECRET…" or "SETUP_CODE…" | A value from Part 2 is missing or too short. Fix it in **Environment variables**, then **Trigger deploy**. |
| "Could not reach the league server" | Wait a minute and refresh. If it persists, check **Deploys** in Netlify for a failed deploy. |
| "Wrong setup code" | Type the `SETUP_CODE` exactly as saved in Netlify (capitals matter). |
| "Wrong owner code" | Type the `OWNER_CODE` exactly as saved in Netlify (capitals matter). If you never added one, use your `SETUP_CODE`. |
| "Site owner sign-in needs an owner code of at least 10 characters" | Add an `OWNER_CODE` of 10 or more characters in **Environment variables**, then **Trigger deploy**. |
| "Your site owner sign-in has ended" | It lasts 12 hours, or until the owner code changes. Sign in again with **Site owner sign-in**. |
| Nobody can sign in as Commissioner | Use **Site owner sign-in**, then set the Commissioner's PIN or make someone else Commissioner. |
| "Wrong join code" | The member should ask the Commissioner for the current code, or use their personal invite link (League setup → Invites). Capitals don't matter for the join code. |
| "Too many attempts from this connection" | More than 30 sign-in attempts in an hour from one place (for example the clubhouse Wi-Fi). Wait an hour. |
| Page shows "Page not found" | In GitHub, check that `public`, `netlify`, `netlify.toml` and `package.json` sit at the top level of the repository, not inside another folder. |
| A red message stays at the top of the page | Read it; it says what was not saved and why. Click Dismiss, then redo that one change. |
| Someone gets no tee time reminders | In **My account → Tee time reminders**, tap **Send a test message**. Nothing arrives: check the phone isn't on silent or in a Focus mode, and that notifications are allowed for the league in the phone's **Settings**. On iPhone, they must use the league from the home screen icon. "Sign-up has expired": tap **Turn on reminders** to sign up again. |
| Reminders stopped for everyone | They only run on the published site, not on previews. In Netlify, open **Logs**, then **Functions**, and pick **reminders**: it should show a run every 10 minutes. |
