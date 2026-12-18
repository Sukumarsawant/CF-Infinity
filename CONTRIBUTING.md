# Contributing to CF Infinity

Thanks for wanting to help improve CF Infinity! Whether you're fixing a bug, polishing dark mode, or adding a new feature, this guide covers how the extension is put together and what to keep in mind before opening a pull request.

## Ways to contribute

- **Report a bug:** [Open an issue](https://github.com/Sukumarsawant/CF-Infinity/issues) with your browser and version, extension version (shown at the top of Settings), the Codeforces URL where it happened, steps to reproduce, and any errors from DevTools (both the page console and the extension background worker).
- **Suggest a feature:** [Request a feature](https://github.com/Sukumarsawant/CF-Infinity/issues/new?template=feature.yml&title=Feature+request%3A+) and explain the use case.
- **Submit a pull request:** For larger features or anything needing new permissions, please open an issue first so we can agree on the approach before you write a lot of code.

## Local setup

CF Infinity has **no build step** and **no npm dependencies** — it runs plain HTML, CSS, and JavaScript.

1. Fork the repository and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/CF-Infinity.git
   ```
2. Create a branch from `main`:
   ```bash
   git checkout -b fix/short-description
   ```
3. Load the folder as an unpacked extension:
   - **Chrome / Edge:** Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select the repo root (the folder with `manifest.json`). After making edits, click the reload icon on the extension card and refresh the Codeforces tab.
   - **Firefox (128+):** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `manifest.json`.

## Project guidelines

- **Shared namespace & structure:** Content scripts in `src/` wrap their code in an IIFE `(() => { ... })()` and share utilities via `globalThis.Zenith`. Keep new features modular in `src/` and register script/page matches in `manifest.json` (remember both `https://codeforces.com/...` and `https://www.codeforces.com/...`).
- **Respect Codeforces API rate limits:** Route Codeforces API requests through `Z.cfApi` in `src/cf-api.js`, which queues calls with a ~2.1s gap and omits credentials. Cache heavy responses in `chrome.storage.local` where appropriate rather than polling repeatedly.
- **Privacy & permissions:** Everything stays on the user's device (`chrome.storage.local`). Do not add analytics, telemetry, remote scripts, or external servers, and avoid adding new `permissions` or `host_permissions` unless strictly required and discussed first.
- **Feature toggle in Settings:** Every user-facing feature should have an on/off switch in `settings/settings.html` (with `data-key`) and a default entry in `DEFAULTS` in `settings/settings.js` (stored under `"zenith-settings"`). Features that fetch large amounts of data or significantly alter Codeforces pages should default to `false`.
- **Styling & dark mode:** Put content-script styles in `styles.css`. `src/cf-api.js` injects `styles.css` into a `<style id="zenith-style">` element on the page so `src/theme.js` (and Dark Reader) can recolour it alongside Codeforces. Reuse Codeforces' own box classes (e.g., `roundbox sidebox borderTopRound`) where it fits, and test in both light and dark mode.
- **XSS safety:** Escape any untrusted text (handles, problem names, contest titles, API responses) before building HTML strings, or prefer `textContent` / DOM APIs.
- **Cross-browser support:** Keep changes working on Chrome, Edge, and Firefox 128+. Preserve `background.service_worker` (Chromium) alongside `background.scripts` and `browser_specific_settings.gecko` (Firefox) in `manifest.json`.
- **Third-party code:** If you adapt any external code, document it and its license in `THIRD_PARTY_NOTICES.md`.

## Pull request checklist

- Keep each PR focused on a single fix or feature.
- Do not bump `version` in `manifest.json` — maintainers handle version bumps at release time.
- Test manually on the relevant Codeforces pages:
  - With the feature switched **on** and **off** in Settings.
  - In both **light mode** and **dark mode** (`☾`).
  - On Chromium (Chrome/Edge) and, if possible, Firefox 128+.
- Describe what changed, why, and how you tested it in your PR description, and include screenshots or short clips for UI changes.
