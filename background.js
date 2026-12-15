// Zenith background worker: sends parsed problems to the code editor on your computer, the same
// way Competitive Companion does, by POSTing JSON to http://localhost:<port>/. Editors and tools
// such as CP Editor, cph (VS Code), CPH for Sublime and FastOlympicCoding listen on these ports.
const DEFAULT_PORTS = [1327, 4244, 6174, 10042, 10043, 10045, 27121];
const SETTINGS_KEY = "zenith-settings";

// The ports Competitive Companion's receivers listen on: cph (VS Code) 27121, CP Editor 10045, and the rest.
async function ports() {
  return [...DEFAULT_PORTS];
}

async function post(port, task) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch(`http://localhost:${port}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(task),
      signal: controller.signal
    });
    return response.ok || response.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Sends each problem to every port; one batch at a time so an editor gets them in order.
async function send(tasks) {
  const list = await ports();
  const reached = new Set();
  for (const task of tasks) {
    const results = await Promise.all(list.map(async (port) => [port, await post(port, task)]));
    results.filter(([, ok]) => ok).forEach(([port]) => reached.add(port));
  }
  return { ports: [...reached].sort((a, b) => a - b), tried: list };
}

// Clicking the Zenith icon opens the settings page (or brings it forward if it's already open).
chrome.action?.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  // Dark mode needs the text of Codeforces' stylesheets, which are served from another address.
  if (message?.type === "zenith-fetch-css") {
    let url = null;
    try { url = new URL(message.url); } catch { url = null; }
    const allowed = url && url.protocol === "https:" && /(^|\.)codeforces\.(com|org)$/.test(url.hostname);
    if (!allowed) { reply({ text: "" }); return false; }
    fetch(url.href, { credentials: "omit" }).then((r) => (r.ok ? r.text() : "")).then((text) => reply({ text }), () => reply({ text: "" }));
    return true;
  }
  if (message?.type === "zenith-open-tracker") { chrome.tabs.create({ url: chrome.runtime.getURL("tracker/tracker.html") }); return false; }
  if (message?.type !== "zenith-send-to-editor" || !Array.isArray(message.tasks)) return false;
  send(message.tasks).then(reply, (error) => reply({ ports: [], error: String(error) }));
  return true; // reply asynchronously
});

if (typeof module !== "undefined") module.exports = { send, ports, DEFAULT_PORTS };
