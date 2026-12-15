<p align="center"><img src="icons/icon128.png" width="96" alt="CF Infinity logo"></p>

# CF Infinity — Codeforces Toolkit

An all-in-one Chrome/Edge Manifest V3 extension for Codeforces, so you don't need a separate extension for each job. Click the CF Infinity icon to open its settings page, where each feature can be switched on or off, or found with the search box.

CF Infinity hasn't launched yet, so it's numbered 0.x; 1.0.0 will be the launch. Source and downloads: https://github.com/Sukumarsawant/CF-Infinity

## Live rating graph

On a contest's main page, CF Infinity adds a live rating graph in the style of CodeChef's live ratings. Every minute it reads the standings, predicts your new rating with Carrot's exact method, and plots it over the Codeforces rank colour bands, with your rivals on the same graph.

- **Your handle on top**, in its rank colour, with your predicted rating, change, rank and performance under it.
- **Rivals:** press **+ Rival** to add up to five handles. Each gets its own line and a chip with its predicted rating; × removes it. Rivals are kept for every contest.
- **Zoom:** works like the official Codeforces graph. Click the graph once to turn zoom on, then scroll to zoom both axes around the cursor. Zooming out stops at the whole graph, and dragging pans without going past its edges. + and − zoom around the middle; double-click or ⟲ shows the whole graph.
- **Solid lines** for every series, including the past-contest start-to-finish line.
- **Hover** shows every line's rating, change and rank at that minute.
- **Fast to open:** the line recorded earlier shows at once, and the big rating list is kept for 12 hours, so after the first visit only the standings are downloaded.

## Standings: Carrot's columns

On a contest's standings pages (including friends standings and rooms), CF Infinity adds Carrot's three columns at the end of the table:

| Column | While the contest is running | Once Codeforces publishes ratings |
| --- | --- | --- |
| **Π** | Performance: the rating at which this result gives no change, in its rank colour | Same, from the official pre-contest ratings |
| **Δ** | Predicted rating change; the header shows how fresh it is (*Just now*, *3m old*) | Official change; the header says *Final* |
| **⮭** | Rating needed for the next rank, e.g. `+35 ⭜ E`; the cell turns green when Δ already reaches it | Rank change, e.g. `S ⭜ E`, or `N/C` for no change |

Rows that aren't rated (virtual, out of competition, unrated accounts in a finished contest) show N/A. During the contest the columns refresh every two minutes. The numbers match Carrot's own calculator exactly, including how it treats new accounts that Codeforces reports with an old rating of 0.

## College and country standings

Next to *Friends standings* in the contest menu, CF Infinity adds **College standings** and **Country standings** tabs, using your organization and country from your Codeforces profile. **College standings** uses Codeforces' own user lists: the first time, CF Infinity makes a private list called *CF Infinity college* in your Codeforces account (see your Lists page), fills it with your college's members from its ratings page (up to 1000, plus you) and refreshes it once a week. The tab then opens Codeforces' own standings filtered by that list, so Codeforces draws it, with its own *show unofficial* box, as fast as normal standings. **Country standings** filters the full standings by your country's rated users, a list downloaded once a week, so after the first time it opens at once. It's drawn in Codeforces' own standings box with the Π, Δ and ⮭ columns and an Accepted / Tried row, and if you took part virtually your own row is added where your result would place you.

## Dark mode

A ☾ button next to the language flags switches the whole site to dark, and ☀ switches it back. It works the way Dark Reader's dynamic mode does. Every stylesheet on the page is read rule by rule, and each colour is remapped by its role: backgrounds go dark, text goes light and borders go to a middle grey, each keeping its hue. The remapped rules sit right after the originals with the same selectors, so the page lays out exactly as in light mode. Inline colours and chart colours are remapped the same way, pictures are left alone, and the Codeforces logo, formulas and the empty heatmap cells are inverted as in Dark Reader's own Codeforces fixes. The choice is remembered and is also on the settings page. To read Codeforces' stylesheets, which come from codeforces.org, CF Infinity asks for access to that address too.

## Problemset filters

On the problemset page, a **Pick problems** box in the sidebar, styled like Codeforces' own boxes and right under its *Filter Problems* box, lets you choose a division from a dropdown (Div 1, Div 2, Div 3, Div 4, Div 1 + 2, Educational, Other), then problem letters (A to H, and I or later), so you can get only Div 2 B, or Div 3 C and D. **Sort** orders them newest or oldest first, by rating either way, or by how many people solved them. Like Codeforces' own filter box, your choices take effect when you press **Apply**. The matching problems replace the rows of Codeforces' own table, drawn exactly like its own rows (submit icon, rating, solved count, and tags shown or hidden by Codeforces' *Show tags for unsolved problems* setting), with your solved problems in green and tried ones in red, and Codeforces' own tag and rating filters still apply. **Clear** puts the normal table back. Your choice is remembered.

## Friends tracker

Click the CF Infinity icon and **Open friends tracker**. You choose who to track: add handles one by one, or press **Import Codeforces friends** to add your whole friends list (CF Infinity warns you first, since a long list gets messy and makes problem pages slower to check). CF Infinity never reads your friends list on its own. For each handle you track it shows:

- rating, in its rank colour
- last rated contest and the change it gave
- problems solved in the last 7 days, with links
- when they were last online
- a feed of everyone's recent solves

## Profile analytics

Under the official activity heatmap on any profile, CF Infinity adds four boxes:

- **Rating-Based Heatmap:** one square per day, coloured by the hardest problem solved that day. Pick *Last 365 days* or any year. Under it: problems solved all time, in the last year and in the last month, and the longest run of solving days for each.
- **Problem Ratings:** problems solved at each rating, as bars in rank colours.
- **Tags Solved:** a donut of solved problems by tag, with a `tag : count` legend.
- **Unsolved Problems:** how many you tried but haven't solved, with a link to each.

## Compare users on the official rating graph

On any profile, a **Compare** row sits above Codeforces' own rating graph. Type one or more handles (separated by commas or spaces) and press Add: each user's rating history is drawn on the same graph in its own colour, and the axes widen to fit. The official graph keeps its look, zoom and tooltips; hovering a compared user's point shows their rating, change, rank, contest and date. Remove a user with × on their chip. The list is remembered, up to 8 users, and comes back when you switch between "Only rated" and "All". Compared lines are drawn thin with small dots, underneath the profile owner's own line, and **⤢ Expand** opens the graph large in the middle of the screen (Esc closes it).

## Solve streak

Your profile shows a 🔥 **Solve streak** line right under the contest rating: the number of days in a row with at least one accepted solution, and your best streak. The fire is lit once you've solved something today, and greyed out while today's solve is still to do. Days follow your own computer's calendar.

## Problem helper

On problem pages (contest, problemset and gym):

- **Rating and tags stay hidden**, each behind its own *Click to reveal* in the Problem tags box, so revealing the rating doesn't give away the tags. *Hide* covers them again.
- **Solved status:** the *Your progress* box says whether you've solved it, tried it, or not submitted yet.
- **Timer:** hidden by default. Press **⏱ Show timer** in *Your progress* to show it (CF Infinity remembers). It starts when you open a problem you haven't solved, pauses when you leave the page and carries on when you come back. The ⚡ button beside Pause and Reset means it starts by itself; click for ✋, where you press Start yourself.

## Friends' submissions

On every problem page, a **Friends' submissions** box in the sidebar lists the handles you track who solved the problem (not you: your own status is in Your progress, just below), earliest first, each with a link to the accepted solution and when it was sent. Add a handle straight from the box, or press **Manage** to open the friends tracker. Each handle's solved problems are read once and kept for 10 minutes, so moving between problems is quick; the first check takes about 2 seconds per handle.

## Code editor

A code editor on every problem page runs your code with Codeforces' own **Custom Invocation** (the Custom test tab), so nothing runs on CF Infinity's side. Like HackerRank, use the layout icons to choose **Below** to have it under the problem, or **Side by side** to keep the problem on the left and the editor on the right (drag its left edge to resize). The − button minimises it in place, like the live rating graph, and + opens it again; CF Infinity remembers your choice. Turn the editor off altogether on the settings page. Pick a language, write or paste your code, pick a sample or type your own input and press **Run** (or Ctrl+Enter). **Stop** cancels a run that's taking too long. **Submit** sends your code to Codeforces for the problem, after you confirm, and takes you to your submissions. The output and the time and memory used show under it, with a mark when it matches the sample. **Run all samples** runs each sample in turn and marks it passed or wrong, with your output next to the expected one. Your code is kept per problem, and your language is remembered. You need to be signed in to Codeforces. If Codeforces refuses a run, the editor shows Codeforces' own reply. Run and Submit both use Codeforces' own servers, so they can be slow or fail when Codeforces is busy, such as during big contests; the editor says so too. In side-by-side mode the editor takes the page's own colours, so it matches dark themes.

## Problem ratings

Like CF GetRating: each problem's difficulty rating is one click away on problem pages (in the Problem tags box, even when Codeforces hides tags), and shows beside each problem in the problemset and contest problem lists. Ratings come from the Codeforces API and are kept for a day. Turn it off on the settings page if you'd rather not see them.

## Send to editor

Like Competitive Companion: on a problem page, **Send to editor** sends the problem's name, time and memory limits and sample tests to the editor on your computer. On a contest's *Complete problemset* page, **Send all to editor** sends every problem as one batch. It uses Competitive Companion's format and ports (1327, 4244, 6174, 10042, 10043, 10045, 27121), so CP Editor, cph for VS Code and other receivers work as they are. It is marked Beta: you need one of those receivers running (cph is a VS Code extension), and CF Infinity only sends to their standard ports.

## Switching features on and off

Click the CF Infinity icon in the toolbar to open the settings page and turn any feature on or off. Changes apply right away; the live graph and profile charts need a page reload.

## Install locally

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this folder (the one with `manifest.json`).
4. Open a contest's main page, such as `https://codeforces.com/contest/<id>`.

### Firefox

CF Infinity also runs on Firefox 128 or newer, from the same folder and the same zip. For a quick try, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `manifest.json` (it lasts until Firefox closes).

> **Chrome shows a warning on its extensions page:** *'background.scripts' requires manifest version of 2 or lower* (and one about `browser_specific_settings`). Those two lines are there for Firefox, which needs them. Chrome ignores them, and the extension works normally, so you can ignore the warning.

To keep it in Firefox, upload the zip to the Mozilla Add-on Developer Hub as an unlisted add-on: Mozilla's automatic check signs it, and the signed `.xpi` installs in normal Firefox.

The box appears in the right sidebar, under the contest box. It only runs on the contest's main page, not on problem, standings or submit pages, so it doesn't repeat the work on every tab. CF Infinity uses the handle you're signed in with; ✎ next to it tracks any other handle.

## How the prediction works

- It's a port of [Carrot](https://github.com/meooow25/carrot)'s calculator (MIT), which follows Codeforces' own rating code: seeds, the geometric mean of rank and seed, and both zero-sum corrections. On 6,855 test contestants it gives exactly the same deltas and performance as Carrot.
- Unrated accounts count as 1400, as on Codeforces. Educational rounds only count contestants rated below 2100. Team and "unrated" contests are skipped.
- Codeforces only lists you in the standings after your first submission, so the graph starts then.
- Data comes from the public Codeforces API (`contest.standings`, `user.ratedList`, `contest.ratingChanges`), at most one call every two seconds.
- After the contest, CF Infinity shows the official rating change. For a past contest it didn't record live, it draws a start-to-finish line for you and your rivals.

## Files

- `manifest.json`: the extension and which pages it runs on (Chrome)
- `src/panel.js`: the sidebar box and the chart with rank bands
- `src/predict-cf.js`: the prediction (Carrot port)
- `src/cf-api.js`: shared Codeforces API access (one call every two seconds)
- `src/codeforces.js`: the live graph on the contest page
- `src/standings.js`: the Π, Δ and ⮭ columns on standings pages
- `src/college-standings.js`: the College standings tab and view
- `src/profile.js`: profile analytics and solve streak
- `src/rating-compare.js`: compare users on the official rating graph (runs in the page's own world, since the graph is a page script)
- `src/custom-run.js`: the Run on Codeforces box under problem statements
- `src/friends-submissions.js`: friends who solved the problem, on problem pages
- `src/problem.js`: the problem helper
- `src/editor.js` and `background.js`: send to editor
- `src/problem-rating.js`: problem ratings on problem pages and lists
- `tracker/`: the friends tracker page
- `settings/`: the settings page that opens when you click the CF Infinity icon
- `styles.css`: layout of the box (colours come from the Codeforces page)
- `icons/`: the logo (`logo.png`) and its smaller sizes

Graph history is stored on your device, per contest and handle. CF Infinity never asks for or stores a password or API key.
