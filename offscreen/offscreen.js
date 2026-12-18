// Offscreen poller for Chrome MV3: service workers suspend when idle, so this document
// polls CPH's local server (http://localhost:27121/getSubmit) and forwards pending submissions
// to background.js. Adapted from cph-submit (MIT).
const CPH_SUBMIT_ENDPOINT = "http://localhost:27121/getSubmit";
const POLL_MS = 3000;
let inFlight = false;

async function poll() {
  if (inFlight) return;
  inFlight = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(CPH_SUBMIT_ENDPOINT, {
      method: "GET",
      headers: { "cph-submit": "true" },
      signal: controller.signal
    });
    if (!response.ok) return;
    const data = await response.json();
    if (!data || data.empty) return;
    chrome.runtime.sendMessage({ type: "zenith-cph-submit", payload: data });
  } catch {
    // CPH is not running or timed out; ignore quietly.
  } finally {
    clearTimeout(timer);
    inFlight = false;
  }
}

poll();
setInterval(poll, POLL_MS);
