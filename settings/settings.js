// CF Infinity settings page, opened by clicking the extension's icon: switch each feature on or off.
// Settings are saved in chrome.storage.local under "zenith-settings".
const KEY = "zenith-settings";
const DEFAULTS = {
  toolbarIcon: "full", contestReminders: false,
  liveGraph: true, standingsPerf: true, standingsDelta: true, standingsRank: true,
  collegeStandings: true, profileAnalytics: false, ratingCompare: true, solveStreak: true, problemHelper: true, hideTags: true,
  problemRating: true, showTimer: false, timerAutoStart: true, darkMode: false, problemFilter: true, friendsSubmissions: true, customRun: true, sendToEditor: true, cphSubmit: false,
  friendsColumn: false, editorFocus: true, hideListTag: true, sharingan: false, hackStandings: false, friendsOnline: true
};
document.getElementById("version").textContent = `v${chrome.runtime.getManifest().version}`;
function openTracker(e) {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("tracker/tracker.html") });
}
document.getElementById("manage").__wired = true;
document.getElementById("manage").addEventListener("click", openTracker);
const toast = document.getElementById("toast");
let toastTimer = 0;
const saved = (text) => {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1200);
};
const boxes = [...document.querySelectorAll("input[data-key]")];
const choiceRows = [...document.querySelectorAll(".choice-row[data-choice-key]")];
const titleOf = (box) => box.closest("label").querySelector("b").textContent.replace(/Beta$/, "").trim();
// "All on" turns into "All off" once every switch in the section is on.
const updateAllButtons = () => {
  for (const section of document.querySelectorAll("main section")) {
    const button = section.querySelector(".all");
    const inside = [...section.querySelectorAll("input[data-key]")];
    if (button) button.textContent = inside.every((b) => b.checked) ? "All off" : "All on";
  }
};
const ensureNotificationPermission = () => new Promise((resolve) => {
  try {
    if (!chrome.permissions?.contains) { resolve(true); return; }
    chrome.permissions.contains({ permissions: ["notifications"] }, (has) => {
      if (has) { resolve(true); return; }
      chrome.permissions.request({ permissions: ["notifications"] }, (granted) => resolve(!!granted));
    });
  } catch {
    resolve(false);
  }
});

chrome.storage.local.get([KEY], (stored) => {
  const settings = { ...DEFAULTS, ...(stored[KEY] || {}) };
  const save = (text) => { chrome.storage.local.set({ [KEY]: settings }); updateAllButtons(); saved(text); };
  for (const row of choiceRows) {
    const key = row.dataset.choiceKey;
    const buttons = [...row.querySelectorAll(".seg button[data-value]")];
    const renderChoice = () => {
      const val = settings[key] || DEFAULTS[key];
      for (const b of buttons) {
        const active = b.dataset.value === val;
        b.classList.toggle("selected", active);
        b.setAttribute("aria-checked", String(active));
      }
    };
    for (const b of buttons) {
      b.addEventListener("click", () => {
        settings[key] = b.dataset.value;
        renderChoice();
        save(`Toolbar icon: ${b.textContent}`);
      });
    }
    renderChoice();
  }
  for (const box of boxes) {
    box.checked = !!settings[box.dataset.key];
    box.addEventListener("change", async () => {
      if (box.dataset.key === "contestReminders" && box.checked) {
        const ok = await ensureNotificationPermission();
        if (!ok) {
          box.checked = false;
          settings.contestReminders = false;
          updateAllButtons();
          saved("Notification permission not granted");
          return;
        }
      }
      settings[box.dataset.key] = box.checked;
      save(`${titleOf(box)} ${box.checked ? "on" : "off"}`);
    });
  }
  for (const button of document.querySelectorAll(".all")) {
    button.addEventListener("click", async () => {
      const section = button.closest("section");
      const inside = [...section.querySelectorAll("input[data-key]")];
      const on = !inside.every((b) => b.checked);
      if (on && inside.some((b) => b.dataset.key === "contestReminders")) {
        const ok = await ensureNotificationPermission();
        for (const b of inside) {
          const val = b.dataset.key === "contestReminders" ? ok : on;
          b.checked = val;
          settings[b.dataset.key] = val;
        }
        save(ok ? `${section.querySelector("h2").childNodes[1].textContent} all on` : "Popup on (notifications need permission)");
        return;
      }
      for (const b of inside) { b.checked = on; settings[b.dataset.key] = on; }
      save(`${section.querySelector("h2").childNodes[1].textContent} all ${on ? "on" : "off"}`);
    });
  }
  updateAllButtons();
});

// Search: hides the features that don't match and marks the words that do.
const search = document.getElementById("search");
const count = document.getElementById("count");
const empty = document.getElementById("empty");
const originals = new Map([
  ...boxes.map((b) => [b.closest("label"), b.closest("label").querySelector("span").innerHTML]),
  ...choiceRows.map((r) => [r, r.querySelector("span").innerHTML])
]);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const filter = () => {
  const q = search.value.trim().toLowerCase();
  let shown = 0;
  for (const [row, html] of originals) {
    const span = row.querySelector("span");
    span.innerHTML = html;
    const match = !q || span.textContent.toLowerCase().includes(q);
    row.hidden = !match;
    if (match) shown++;
    if (match && q) {
      for (const el of span.querySelectorAll("b, small")) {
        for (const node of [...el.childNodes]) {
          if (node.nodeType !== 3 || !node.textContent.toLowerCase().includes(q)) continue;
          const wrap = document.createElement("span");
          wrap.innerHTML = node.textContent.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]).replace(new RegExp(escape(q.replace(/[&<>]/g, "")), "gi"), (m) => `<mark>${m}</mark>`);
          node.replaceWith(...wrap.childNodes);
        }
      }
    }
  }
  for (const section of document.querySelectorAll("main section")) section.hidden = ![...section.querySelectorAll("label, .choice-row")].some((l) => !l.hidden);
  count.textContent = q ? `${shown} of ${originals.size} features` : `${originals.size} features`;
  empty.hidden = shown > 0;
  // The "Manage handles" link is rebuilt with the text, so wire it again.
  const manage = document.getElementById("manage");
  if (manage && !manage.__wired) { manage.__wired = true; manage.addEventListener("click", openTracker); }
};
search.addEventListener("input", filter);
filter();
