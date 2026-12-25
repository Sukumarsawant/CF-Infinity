<p align="center"><img src="icons/icon128.png" width="96" alt="CF Infinity logo"></p>

<h1 align="center">CF Infinity — Codeforces Toolkit</h1>

<p align="center">
  Every Codeforces extension you use, in one.<br>
  Live rating graph · Carrot standings columns · college &amp; country standings · hack standings · dark mode ·
  an in-page code editor · friends tracking · Sharingan · profile analytics · and an on/off switch for each of them.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/hohcbbjpibjnndmmmibbgaooghbdceih"><img src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from the Chrome Web Store"></a>
  <a href="https://addons.mozilla.org/en-US/firefox/addon/cf-infinity/"><img src="https://img.shields.io/badge/Firefox_Add--ons-Install-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Install from Firefox Add-ons"></a>
  <a href="https://buymeacoffee.com/sukumarsawant"><img src="https://img.shields.io/badge/Buy_Me_a_Coffee-Support-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

<p align="center">
  <a href="https://github.com/Sukumarsawant/CF-Infinity/releases/tag/v0"><b>Download</b></a> ·
  <a href="https://github.com/Sukumarsawant/CF-Infinity/issues/new?template=feature.yml&title=Feature+request%3A+">Request a feature</a> ·
  <a href="https://github.com/Sukumarsawant/CF-Infinity/issues">Report a problem</a>
</p>

https://github.com/user-attachments/assets/30bbe6a4-776c-48e3-873f-fffc008b1676

<p align="center"><img src="docs/problemset.png" alt="The Codeforces problemset with CF Infinity's Pick problems and Sharingan boxes" width="860"></p>

> The screenshots on this page use made-up handles and sample data, so nobody's real account is shown.

CF Infinity is a Manifest V3 extension for Chrome, Edge and Firefox (128 or newer). It has no build step and no server of its own: it talks to the public Codeforces API, optional public contest schedules you enable, and the Codeforces pages you already have open, and keeps its data on your device. Click its toolbar icon to open the settings page (or switch **Toolbar icon** to **Quick popup** for the compact popup).

## What's inside

| | Feature | In one line |
| --- | --- | --- |
| 📅 | **Quick popup &amp; contest timeline** | Opt-in toolbar popup (**Toolbar icon: Quick popup**) with Dark mode, Friends, Settings, and upcoming contests with optional multi-platform support and alerts |
| 📈 | **Live rating graph** | Predicted rating during a contest, with rivals on the same graph |
| 🥕 | **Standings columns** | Π performance, Δ rating change and ⮭ rank-up, matching Carrot exactly |
| 🏫 | **College and country standings** | Tabs on the standings page for your organization and your country |
| 🔨 | **Hack standings** | Ranks a contest's hackers by points, with hacks per problem *(off by default)* |
| 🌙 | **Dark mode** | Rebuilt the way Dark Reader's dynamic mode works, with a ☾ button in the header |
| ⌨️ | **Code editor** | Write and run code under the problem or beside it, with LeetCode and CodeChef looks and 14 colour themes |
| 🎯 | **Pick problems** | Only Div 2 B? Choose a division and letters, then sort, and the table follows |
| 👁 | **Sharingan** | Type any user and the problemset lists only what they solved *(off by default)* |
| 🟢 | **Friends online** | Which of the friends you track are on Codeforces right now, on your own profile page |
| 👥 | **Friends tracker, submissions and badges** | Who solved the problem you're reading, and what your friends have been up to |
| 📊 | **Profile analytics** | Rating heatmap, problem ratings, tags, unsolved problems *(off by default)* |
| 🔥 | **Solve streak, compare users** | Days in a row with an accepted solution; other handles drawn on the official rating graph |
| 🧰 | **Problem helper** | Hidden rating and tags, solved status, timer, problem ratings, send to editor |

## Code editor

<p align="center">
  <img src="docs/editor-leetcode.png" alt="The editor with the LeetCode look in dark mode" width="49%">
  <img src="docs/editor-codechef.png" alt="The editor with the CodeChef look" width="49%">
</p>

A code editor sits on every problem page and runs your code with Codeforces' own **Custom Invocation** (the Custom test tab), so nothing runs on CF Infinity's side. You need to be signed in to Codeforces.

- **Layouts:** under the problem, or side by side with the problem on the left (drag the edge to resize). In the side layout Codeforces' right column is hidden so the problem gets the room; the *Focus mode* switch turns that off.
- **Looks:** the ⚙ button opens **Look** (CF Infinity, LeetCode or CodeChef) and **Colour theme**. A look restyles the whole editor, in light and dark, and follows the ☾ button. The colour themes are VS Code Dark+ and Light+, Monokai, Dracula, One Dark, GitHub Dark and Light, Solarized Dark and Light, Nord, Tokyo Night, Gruvbox and Night Owl.
- **Templates:** `{ }` opens a panel where you write the starter code for each language (C++, Python, Java, Rust, Go). With *Start new problems with this template* ticked, a problem you haven't touched opens with it. **↺** puts the template back.
- **Running:** **Run** (or Ctrl+Enter) uses your own input or a sample; **Run all samples** marks each sample *Passed* or *Wrong answer* with your output beside the expected one; **Stop** cancels; **Submit** sends the code to Codeforces after you confirm. Your code is kept per problem.
- **Submit without leaving:** **Submit** sends your code from the page and shows the verdict right under the editor: queued, running on test N, then Accepted (with time, memory and tests passed) or the failure and the test it failed on.
- **Honest warning:** Run and Submit use Codeforces' own servers, so they can be slow during big contests. The editor says so once, and you can close the note for good.

## Problemset: Pick problems and Sharingan

These live in the problemset sidebar, in the same style as Codeforces' own boxes. Each one folds up with its − button.

- **Pick problems:** choose a division (Div 1 to Div 4, Div 1 + 2, Educational, Other), then problem letters (A to H, I or later), and a sort order. The table changes only when you press **Apply**; the matching problems replace its rows, drawn like Codeforces' own, and Codeforces' tag and rating filters still apply. **Clear** puts the normal table back.
- **Sharingan** *(off by default)*: type a handle and press **Show**, and the table lists only the problems that user solved. **Only problems I haven't solved** shows what they solved that you haven't. Everything else on the page keeps working on top of their list: the difficulty and tag filters, Pick problems, *Hide solved problems*, *Show tags for unsolved problems*, and the ⚡ and ✓ column buttons, which sort the list in place (press again to flip). The red switch turns Sharingan off and on without forgetting the handle, and it stays on across page loads. It reads the user's public submissions, so hidden ones can't be seen.
- **Friends on the problemset** *(off by default)*: small round badges at the end of a problem's row for the friends who solved it, with a hover list.

## Friends online, tracker and friends' submissions

<p align="center"><img src="docs/friends-online.png" alt="The Friends online box" width="300"></p>

**Friends online** is a box in the right column of your own profile page (and only there). It lists the friends you track who are on Codeforces now, with a green dot, most recent first; *Show all* lists everyone, and − folds it up. The API's last-online time only records activity, so the box also reads each friend's profile page for its *Last visit* line (up to 40 friends every two minutes, shared between tabs).


<p align="center"><img src="docs/tracker.png" alt="The friends tracker page with sample handles" width="760"></p>

Click the CF Infinity icon and open the **Friends** tab. You choose who to track: add handles one by one, or press **Import Codeforces friends** (CF Infinity warns you first, since a long list gets messy). It never reads your friends list on its own. For each handle it shows the rating in its rank colour, the last rated contest and its change, problems solved in the last 7 days, and when they were last seen online. The table appears at once and the activity columns fill in one handle at a time. **Reset list** deletes every handle, after asking.

On every problem page, the **Friends' submissions** box lists the tracked handles that solved it (earliest first, each with a link to the accepted solution), and shows the latest attempt of someone who tried but didn't solve it. A **+** adds a handle from the box.

## Live rating graph

<p align="center"><img src="docs/live-graph.png" alt="The live rating graph in light and dark mode, with two rivals" width="620"></p>

On a contest's main page, CF Infinity adds a live rating graph in the style of CodeChef's live ratings. Every minute it reads the standings, predicts your new rating with Carrot's exact method, and plots it over the Codeforces rank colour bands.

- **Rivals:** press **+ Rival** to add up to five handles. Each gets its own line and a chip with its predicted rating; × removes it. Rivals are kept for every contest.
- **Zoom:** works like the official Codeforces graph. Click the graph once to turn zoom on, then scroll to zoom around the cursor; dragging pans; double-click or ⟲ shows the whole graph.
- **Hover** shows every line's rating, change and rank at that minute.
- **Fast to open:** the line recorded earlier shows at once, and the big rating list is kept for 12 hours.

## Standings

On a contest's standings pages (including friends standings and rooms), CF Infinity adds Carrot's three columns at the end of the table:

| Column | While the contest is running | Once Codeforces publishes ratings |
| --- | --- | --- |
| **Π** | Performance: the rating at which this result gives no change, in its rank colour | Same, from the official pre-contest ratings |
| **Δ** | Predicted rating change; the header shows how fresh it is | Official change; the header says *Final* |
| **⮭** | Rating needed for the next rank, e.g. `+35 ⭜ E` | Rank change, e.g. `S ⭜ E`, or `N/C` for no change |

Rows that aren't rated show N/A. During the contest the columns refresh every two minutes, and the numbers match Carrot's own calculator exactly.

The contest menu also gets tabs, **only while you are on a standings page**:

- **College standings** use Codeforces' own user lists: the first time, CF Infinity makes a private list called *CF Infinity college* in your Codeforces account (see your Lists page), fills it with your college's members (up to 1000, plus you) and refreshes it once a week. The tab opens Codeforces' own standings filtered by that list. The small "CF Infinity college" tag Codeforces pins at the bottom right is hidden by default (a setting).
- **Country standings** filter the full standings by your country's rated users, a list downloaded once a week. If you took part virtually, your own row is added where your result would place you.
- **Hack standings** *(off by default)* rank the contest's hackers: +100 for a successful hack and −50 for an unsuccessful one, as on Codeforces, with successful hacks per problem (so weak tests stand out) and the most hacked contestants. It reads one Codeforces call, kept for a minute, with a Refresh button.

## Dark mode

A ☾ button next to the language flags switches the whole site to dark, and ☀ switches it back. It works the way Dark Reader's dynamic mode does: every stylesheet on the page is read rule by rule, and each colour is remapped by its role (backgrounds dark, text light, borders mid-grey), keeping its hue, so the page lays out exactly as in light mode. Inline and chart colours are remapped the same way, pictures are left alone, and the logo, formulas and empty heatmap cells are handled like Dark Reader's own Codeforces fixes. The choice is remembered. To read Codeforces' stylesheets, which come from codeforces.org, CF Infinity asks for access to that address too.

## Profiles

- **Solve streak** 🔥: under the contest rating, the days in a row with an accepted solution and your best streak. Days follow your own computer's calendar. With the analytics charts off it only downloads the latest 3,000 submissions.
- **Analytics charts** *(off by default, they need the whole submission history)*: a rating-based heatmap (one square per day, coloured by the hardest problem solved), problem ratings as rank-coloured bars, a donut of solved problems by tag, and the unsolved problems you tried.
- **Compare users:** type handles above the official rating graph and each user's history is drawn on it in its own colour. The official graph keeps its look, zoom and tooltips. The list is remembered (up to 8), and **⤢** opens the graph large.

## Problem helper

On problem pages (contest, problemset and gym):

- **Rating and tags stay hidden**, each behind its own *Click to reveal*, so revealing the rating doesn't give away the tags.
- **Problem ratings:** like CF GetRating, the difficulty is one click away, and shown beside each problem in problem lists and as a coloured Rating column in submission tables. Ratings come from the Codeforces API and are kept for a day.
- **Your progress:** whether you've solved it, tried it, or not submitted yet. An optional timer (hidden by default) starts when you open a problem you haven't solved, keeps running through reloads and other tabs, and stops at the time you sent the accepted submission, even one sent from another tab or device (while it runs, it checks your submissions once a minute). ⚡ means it starts by itself; click for ✋ to press Start yourself.
- **Send to editor:** like Competitive Companion, it sends the problem's name, limits and samples to an editor on your computer (CP Editor, cph for VS Code and other receivers, on their standard ports), or every problem of a contest from its *Complete problemset* page. Marked Beta: you need one of those receivers running.
- **Submit from editor** *(off by default)*: replaces the separate CPH Submit extension so you can submit solutions straight from cph (VS Code) to Codeforces, automatically selecting the problem, language and code and opening the submission status page.

## Settings

<p align="center"><img src="docs/settings.png" alt="The settings page with a switch for every feature" width="640"></p>

Every feature has a switch, grouped by where it appears, with a search box and an **All on / All off** button per group. Changes save right away; the live graph and the profile charts need a page reload. Features that load a lot of data (analytics charts, the problemset friends badges) and the newest ones (Hack standings, Sharingan) start off. **💡 Request a feature** opens a new issue on GitHub.

## Install

Install it from a store:

- **Chrome:** [Chrome Web Store](https://chromewebstore.google.com/detail/hohcbbjpibjnndmmmibbgaooghbdceih)
- **Firefox:** [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/cf-infinity/)

The store versions can be a little behind this repository while a new version is in review.

Or load it by hand: download `cf-infinity-v0.zip` (Chrome and Edge) from the [release page](https://github.com/Sukumarsawant/CF-Infinity/releases/tag/v0) and unzip it. Then:

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Choose **Load unpacked** and select the unzipped folder (the one with `manifest.json`).
3. Open a contest page, such as `https://codeforces.com/contest/<id>`, or the problemset.

CF Infinity hasn't launched yet, so it's numbered 0.x; 1.0.0 will be the launch.

### Firefox

CF Infinity runs on Firefox 128 or newer, using `cf-infinity-v0-firefox.zip` from the same release page (the code is the same; only the manifest differs). For a quick try, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `manifest.json` (it lasts until Firefox closes). To keep it, upload the zip to the Mozilla Add-on Developer Hub as an unlisted add-on: Mozilla's automatic check signs it, and the signed `.xpi` installs in normal Firefox.

> Loading the repository folder itself in Chrome shows a warning, *'background.scripts' requires manifest version of 2 or lower*. That line is there for Firefox, and the release zip for Chrome leaves it out. `python scripts/build-zips.py` builds both zips.

Every pull request and every push to `main` runs the same checks on GitHub (`.github/workflows/ci.yml`), and the run keeps both zips to download. To run them yourself: `python scripts/build-zips.py dist && python scripts/check-extension.py dist`, then unzip `dist/cf-infinity-v0-firefox.zip` into a folder and run `npx web-ext lint --source-dir <that folder>`.

## Privacy and limits

- Everything is stored on your device (`chrome.storage.local`). CF Infinity never asks for or stores a password or API key, and it has no server.
- It uses the public Codeforces API (`contest.standings`, `contest.hacks`, `user.ratedList`, `user.info`, `user.status`, `problemset.problems`, `contest.ratingChanges` and a few more), with at most one call every two seconds per page, and reads a few Codeforces pages you could open yourself (profile pages for *Last visit*, your friends page when you press Import, your lists for college standings).
- Run and Submit go through your own signed-in Codeforces session, as if you used the page yourself.

## How the prediction works

- It's a port of [Carrot](https://github.com/meooow25/carrot)'s calculator (MIT), which follows Codeforces' own rating code: seeds, the geometric mean of rank and seed, and both zero-sum corrections. On 6,855 test contestants it gives exactly the same deltas and performance as Carrot.
- Unrated accounts count as 1400, as on Codeforces. Educational rounds only count contestants rated below 2100. Team and "unrated" contests are skipped.
- Codeforces only lists you in the standings after your first submission, so the graph starts then.
- After the contest, CF Infinity shows the official rating change. For a past contest it didn't record live, it draws a start-to-finish line for you and your rivals.

## Quick popup & contest timeline

By default, clicking the CF Infinity toolbar icon opens the full Settings page. Switch **Toolbar icon** to **Quick popup** in Settings to open the compact popup instead:

- **CF Infinity first:** Quick toggle for **Dark mode** on Codeforces, shortcuts for **Friends** tracker and **Settings**, plus a **Full page** button in the header to jump to Settings anytime.
- **Upcoming & live contests:** Shows **Codeforces** contests out of the box, with optional support for **CodeChef**, **LeetCode**, **AtCoder**, **HackerEarth**, **HackerRank**, and **GeeksforGeeks** (each site's schedule permission is requested only when you enable it in **Platforms**).
- **Local timezone & live countdowns:** Converts contest start times to your local time zone (12-hour AM/PM by default, with a 24-hour option) with live countdowns, registration links, and **+ Cal** Google Calendar export.
- **Optional contest alerts:** Browser notifications start off by default (`notifications` permission is requested only when enabled). Choose reminder lead times (`15 min`, `30 min`, `1 hour`, `1 day`, `At start`) and which enabled platforms trigger alerts in **Alerts**.

## Files

- `manifest.json`: the extension and which pages it runs on
- `src/panel.js`: the sidebar box, shared settings and the chart with rank bands
- `src/cf-api.js`: shared Codeforces API access (one call every two seconds) and small shared helpers
- `src/predict-cf.js`: the prediction (Carrot port)
- `src/codeforces.js`: the live graph on the contest page
- `src/standings.js`: the Π, Δ and ⮭ columns
- `src/college-standings.js`, `src/hack-standings.js`: the College, Country and Hack standings tabs
- `src/theme.js`: dark mode
- `src/custom-run.js`: the code editor
- `src/problem-filter.js`: Pick problems and Sharingan
- `src/friends-data.js`, `src/friends-submissions.js`, `src/friends-column.js`, `src/friends-online.js`: friends on problem pages, the problemset and the right column
- `src/profile.js`, `src/rating-compare.js`: profile analytics, solve streak and compare users
- `src/custom-run.js`: the code editor's Run and Submit; `src/vendor/codemirror.js` is the editor itself, built from `editor-src/`
- `src/problem.js`, `src/problem-rating.js`, `src/verdict-watch.js`, `src/editor.js`, `src/cph-submit.js`, `offscreen/` and `background.js`: the problem helper, problem ratings, send to editor, submit from editor, and contest reminder alarms
- `src/contests.js` and `popup/`: the multi-platform contest fetcher, parsers, and toolbar popup
- `settings/`: the unified settings page (Features, Contests, and Friends tabs)
- `styles.css`: layout of everything above (colours come from the Codeforces page)
- `icons/`: the logo and its smaller sizes, and the Sharingan eye
- `docs/`: the screenshots on this page
- `CONTRIBUTING.md`: how to report bugs, set up locally, and submit pull requests

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, coding conventions, and the pull request checklist.

## Credits

[Carrot](https://github.com/meooow25/carrot) for the rating prediction, [CPH](https://github.com/agrawal-d/cph) and [CPH Submit](https://github.com/agrawal-d/cph-submit) for direct editor submission (see `THIRD_PARTY_NOTICES.md`), Dark Reader for the idea behind dark mode, [CF Stopwatch](https://github.com/pratikrkcha/CF-Stopwatch) by [@pratikrkcha](https://github.com/pratikrkcha) for the idea of checking the Codeforces API while the problem timer runs, so a solution sent from another device still stops it (our timer is written separately and takes no code from it), and the Codeforces community extensions that inspired the rest: CF GetRating, Competitive Companion and others.

## Sponsers

![Exa logo](https://exa.imgix.net/site/brand/exa-mark-email.png)

Sponsored by **Exa**, the search engine for AI. [Try Exa Search →](<https://exa.ai/?utm_source=github&utm_medium=readme&utm_campaign=oss_builder_grant&utm_content=oss_bdb33c181e0d638901a8aae4c6b09be5>)
