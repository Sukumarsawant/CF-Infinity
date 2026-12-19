# Privacy policy: CF Infinity

_Last updated: 16 December 2026_

CF Infinity is a browser extension that adds tools to Codeforces. It does not collect your data. This page says what it does and doesn't do.

## What stays on your device
The extension stores these in your browser's local extension storage, on your own computer:
- your settings and on/off switches;
- your friends list (Codeforces handles you add) and your Sharingan handle;
- code you write in the editor, and your templates;
- short-lived caches of public Codeforces data (submissions, standings, ratings), so pages load faster;
- cached upcoming contest schedules, platform filters, and your contest reminder preferences.

None of this is sent to the developer or to any third party. You can clear it at any time by removing the extension or its site data.

## Who the extension talks to
- **Codeforces** (codeforces.com and codeforces.org). It reads the pages you open and Codeforces' public API. When you press Run or Submit, your code is sent to Codeforces through your own signed-in session, exactly as if you had used Codeforces' own buttons. Codeforces' privacy policy applies to that.
- **Public contest schedules.** Codeforces contests are fetched from Codeforces' public API. If you explicitly opt in to other platforms (CodeChef, LeetCode, AtCoder, HackerEarth, HackerRank, GeeksforGeeks), the extension requests access only to each enabled site's public contest schedule endpoint with credentials omitted.
- **Your own computer.** The optional "Send to editor" and "Submit from editor" features communicate only with a local editor (cph or CP Editor) on localhost.

The extension has no servers, no accounts, no analytics, no ads and no tracking. It does not sell or share data, and it does not use data for anything outside its purpose of improving Codeforces.

## Permissions
- `storage` and `unlimitedStorage`: to keep the local data above.
- `offscreen`: on Chromium, to poll a local editor (cph) on localhost in the background for "Submit from editor".
- `alarms`: to schedule local contest reminder timers when you opt in to alerts.
- `notifications` (optional): requested only if you turn on contest reminder alerts.
- Access to Codeforces sites: to run its features on those pages and read Codeforces' contest list.
- Optional access to other contest sites (`www.codechef.com`, `leetcode.com`, `atcoder.jp`, `www.hackerearth.com`, `www.hackerrank.com`, `practiceapi.geeksforgeeks.org`): each host permission is requested individually only when you turn that platform on.
- Access to localhost: only for the optional "Send to editor" and "Submit from editor" features.

## Changes and contact
If this policy changes, the new version will be published in this repository with a new date. Questions or concerns: open an issue at https://github.com/Sukumarsawant/CF-Infinity/issues.
