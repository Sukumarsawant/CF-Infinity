# Zenith — Codeforces Live Rating Graph

A small Chrome/Edge Manifest V3 extension that adds a live rating prediction panel to Codeforces contest pages. It refreshes the public standings once a minute, estimates current rank and rating change, and plots the predicted rating during the contest.

## Install locally

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `Zenith` folder.
4. Open a public Codeforces contest page such as `https://codeforces.com/contest/1976/standings`.
5. Enter your Codeforces handle and select **Track**.

The graph begins collecting points while the page is open. The extension stores your handle per contest, but keeps graph history in the current page session.

## Data and limitations

- Uses the public Codeforces API in the browser; no account credentials or backend are used.
- The estimate is based on the current official standings and the contestants' pre-contest ratings. It is an estimate, not an official rating change.
- Only public official standings are available through the anonymous API. Virtual, unofficial, hidden, gym, and mashup standings may not be available.
- Unrated contestants do not contribute to the rating estimate. An unrated tracked user sees a zero estimate until they have a contest rating.
