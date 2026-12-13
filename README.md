# Zenith — Codeforces Live Rating Graph

A small Chrome/Edge Manifest V3 extension that adds a minimal live rating graph to the right sidebar of Codeforces contest pages. It uses the handle visible on your signed-in Codeforces page, refreshes public standings once a minute, and plots the predicted rating during the contest.

## Install locally

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `Zenith` folder.
4. Open a public Codeforces contest page such as `https://codeforces.com/contest/1976/standings`.
5. Sign in to Codeforces if needed. Zenith detects the handle shown on the page and starts tracking automatically when the contest begins.

The graph appears in the right sidebar. If you open the contest before it starts, Zenith waits and begins sampling when it starts. It stores graph history for the contest on your device.

## Data and limitations

- Opens Codeforces' own sign-in page when you need to log in. Zenith never asks for or stores your password, API key, or API secret.
- Uses the public Codeforces API in the browser; no backend is used.
- The estimate is based on the current official standings and the contestants' pre-contest ratings. It is an estimate, not an official rating change.
- For a past contest, Zenith shows a saved minute-by-minute graph if it recorded the contest live. Otherwise it can show the official rating before and after a rated contest; Codeforces does not publish the old live prediction curve.
- If your handle is missing from the public contest standings, Zenith waits for Codeforces to list your account before drawing a live prediction.
- Only public official standings are available through the anonymous API. Virtual, unofficial, hidden, gym, and mashup standings may not be available.
- An unrated event or account has no rating prediction to plot.
- Contest updates follow Codeforces' API limit by spacing API calls at least two seconds apart.
