// Zenith background worker:
//  1. Sends parsed problems to the code editor on your computer (Competitive Companion format).
//  2. Polls CPH's local server (http://localhost:27121/getSubmit) and opens Codeforces' submit
//     page with the solution filled in, replacing the separate cph-submit extension.
const DEFAULT_PORTS = [1327, 4244, 6174, 10042, 10043, 10045, 27121];
const SETTINGS_KEY = "zenith-settings";
const CPH_SUBMIT_ENDPOINT = "http://localhost:27121/getSubmit";
const CPH_POLL_MS = 3000;
const PENDING_KEY = "zenith-cph-pending";
const PENDING_TTL_MS = 120_000;
const OFFSCREEN_PATH = "offscreen/offscreen.html";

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

// ---- CPH Submit (adapted from cph-submit, MIT) ----

function isCodeforcesUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return (url.protocol === "https:" || url.protocol === "http:") && /(^|\.)codeforces\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

const SUBMIT_RULES = [
  { re: /^\/contest\/(\d+)(?:\/problem\/([^/]+))?\/?$/, to: (m, o) => `${o}/contest/${m[1]}/submit`, submitByIndex: true, indexGroup: 2 },
  { re: /^\/gym\/(\d+)(?:\/problem\/([^/]+))?\/?$/, to: (m, o) => `${o}/gym/${m[1]}/submit`, submitByIndex: true, indexGroup: 2 },
  { re: /^\/problemset\/gymProblem\/(\d+)\/([^/]+)\/?$/, to: (m, o) => `${o}/gym/${m[1]}/submit`, submitByIndex: true, indexGroup: 2 },
  { re: /^\/group\/([^/]+)\/contest\/(\d+)(?:\/problem\/([^/]+))?\/?$/, to: (m, o) => `${o}/group/${m[1]}/contest/${m[2]}/submit`, submitByIndex: true, indexGroup: 3 },
  { re: /^\/edu\/course\/([^/]+)\/lesson\/([^/]+)\/([^/]+)\/practice\/contest\/(\d+)\/problem\/([^/]+)\/?$/, to: (m, o) => `${o}/edu/course/${m[1]}/lesson/${m[2]}/${m[3]}/practice/contest/${m[4]}/submit`, submitByIndex: true, indexGroup: 5 },
  { re: /^\/problemset\/problem\/(\d+)\/([^/]+)\/?$/, to: (m, o) => `${o}/problemset/submit/${m[1]}/${m[2]}`, submitByIndex: false },
  { re: /^\/problemsets\/acmsguru\/problem\/(\d+)\/([^/]+)\/?$/, to: (m, o) => `${o}/problemsets/acmsguru/submit/${m[1]}/${m[2]}`, submitByIndex: false }
];

function resolveSubmitTarget(problemUrl) {
  const fallback = { submitUrl: "https://codeforces.com/problemset/submit", submitByIndex: false, problemIndex: null, unresolved: true };
  try {
    const url = new URL(problemUrl);
    if (!/(^|\.)codeforces\.com$/i.test(url.hostname)) return fallback;
    const origin = url.hostname.toLowerCase() === "www.codeforces.com" ? "https://www.codeforces.com" : "https://codeforces.com";
    for (const rule of SUBMIT_RULES) {
      const match = url.pathname.match(rule.re);
      if (match) {
        return {
          submitUrl: rule.to(match, origin),
          submitByIndex: rule.submitByIndex,
          problemIndex: rule.indexGroup ? match[rule.indexGroup] || null : null,
          unresolved: false
        };
      }
    }
    return { submitUrl: `${origin}/problemset/submit`, submitByIndex: false, problemIndex: null, unresolved: true };
  } catch {
    return fallback;
  }
}

const pendingSubmits = new Map();
let pendingChain = Promise.resolve();
const withPendingLock = (fn) => {
  const next = pendingChain.then(fn, fn);
  pendingChain = next.catch(() => {});
  return next;
};

async function isCphSubmitEnabled() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return false;
  const stored = await chrome.storage.local.get([SETTINGS_KEY]);
  return !!stored?.[SETTINGS_KEY]?.cphSubmit;
}

function storePendingSubmit(tabId, entry) {
  return withPendingLock(async () => {
    pendingSubmits.set(tabId, entry);
    const stored = await chrome.storage.local.get([PENDING_KEY]);
    const map = { ...(stored?.[PENDING_KEY] || {}) };
    const now = Date.now();
    for (const [id, item] of Object.entries(map)) {
      if (!item || now - item.createdAt > PENDING_TTL_MS) delete map[id];
    }
    map[String(tabId)] = entry;
    await chrome.storage.local.set({ [PENDING_KEY]: map });
  });
}

function takePendingSubmit(tabId) {
  if (tabId == null) return Promise.resolve(null);
  return withPendingLock(async () => {
    const now = Date.now();
    let entry = pendingSubmits.get(tabId) || null;
    pendingSubmits.delete(tabId);
    const stored = await chrome.storage.local.get([PENDING_KEY]);
    const map = { ...(stored?.[PENDING_KEY] || {}) };
    if (!entry && map[String(tabId)]) entry = map[String(tabId)];
    delete map[String(tabId)];
    for (const [id, item] of Object.entries(map)) {
      if (!item || now - item.createdAt > PENDING_TTL_MS) delete map[id];
    }
    await chrome.storage.local.set({ [PENDING_KEY]: map });
    if (!entry || now - entry.createdAt > PENDING_TTL_MS) return null;
    return entry;
  });
}

async function handleCphSubmit(payload) {
  if (!payload || payload.empty) return;
  if (typeof payload.sourceCode !== "string" || !payload.sourceCode.length) return;
  if (payload.languageId == null || Number(payload.languageId) === -1) return;
  if (!payload.url || !isCodeforcesUrl(payload.url)) return;
  if (!(await isCphSubmitEnabled())) return;

  const target = resolveSubmitTarget(payload.url);
  // Create a blank tab, persist the pending submission before navigation, then navigate to submitUrl
  // so fast page loads or service worker restarts cannot race ahead of storage persistence.
  const tab = await chrome.tabs.create({ active: true, url: "about:blank" });
  if (tab?.id == null) return;

  try {
    if (tab.windowId != null) chrome.windows?.update?.(tab.windowId, { focused: true })?.catch?.(() => {});
  } catch { /* ignore */ }

  const entry = {
    tabId: tab.id,
    createdAt: Date.now(),
    problemName: payload.problemName || "",
    url: payload.url,
    sourceCode: payload.sourceCode,
    languageId: String(payload.languageId),
    submitByIndex: target.submitByIndex,
    problemIndex: target.problemIndex,
    unresolved: !!target.unresolved
  };
  pendingSubmits.set(tab.id, entry);
  await storePendingSubmit(tab.id, entry);
  await chrome.tabs.update(tab.id, { url: target.submitUrl });
}

// Chrome MV3 keeps polling alive via an offscreen document; Firefox polls directly in this background script.
let offscreenSync = Promise.resolve();
let pollTimer = null;
let pollInFlight = false;

async function pollCphOnce() {
  if (pollInFlight) return;
  pollInFlight = true;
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
    if (data && !data.empty) await handleCphSubmit(data);
  } catch {
    // CPH is not running or timed out; ignore quietly.
  } finally {
    clearTimeout(timer);
    pollInFlight = false;
  }
}

async function hasOffscreenDoc() {
  if (typeof chrome.runtime?.getContexts === "function") {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
    });
    return contexts.length > 0;
  }
  if (typeof chrome.offscreen?.hasDocument === "function") return chrome.offscreen.hasDocument();
  return false;
}

function syncCphPolling() {
  const next = offscreenSync.then(async () => {
    const enabled = await isCphSubmitEnabled();
    if (typeof chrome !== "undefined" && chrome.offscreen) {
      const exists = await hasOffscreenDoc().catch(() => false);
      if (enabled && !exists) {
        try {
          await chrome.offscreen.createDocument({
            url: OFFSCREEN_PATH,
            reasons: ["BLOBS"],
            justification: "Poll local editor (CPH) for pending Codeforces submissions"
          });
        } catch { /* another call may have just created it */ }
      } else if (!enabled && exists) {
        try { await chrome.offscreen.closeDocument(); } catch { /* ignore */ }
      }
    } else if (enabled && !pollTimer) {
      pollCphOnce();
      pollTimer = setInterval(pollCphOnce, CPH_POLL_MS);
    } else if (!enabled && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  });
  offscreenSync = next.catch(() => {});
  return next;
}

if (typeof chrome !== "undefined") {
  // Clicking the Zenith icon opens the settings page (or brings it forward if it's already open).
  chrome.action?.onClicked.addListener(() => chrome.runtime.openOptionsPage());
  chrome.runtime?.onStartup?.addListener(syncCphPolling);
  chrome.runtime?.onInstalled?.addListener(syncCphPolling);
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes[SETTINGS_KEY]) syncCphPolling();
  });
  if (chrome.storage?.local) syncCphPolling();

  chrome.runtime?.onMessage?.addListener((message, sender, reply) => {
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
    if (message?.type === "zenith-cph-submit") { handleCphSubmit(message.payload); return false; }
    if (message?.type === "zenith-cph-take-submit") {
      takePendingSubmit(sender?.tab?.id).then((submit) => reply({ submit }), () => reply({ submit: null }));
      return true;
    }
    if (message?.type !== "zenith-send-to-editor" || !Array.isArray(message.tasks)) return false;
    send(message.tasks).then(reply, (error) => reply({ ports: [], error: String(error) }));
    return true; // reply asynchronously
  });
}

if (typeof module !== "undefined") module.exports = { send, ports, DEFAULT_PORTS, resolveSubmitTarget, isCodeforcesUrl };
