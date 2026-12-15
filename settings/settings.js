// CF Infinity settings page, opened by clicking the extension's icon: switch each feature on or off.
// Settings are saved in chrome.storage.local under "zenith-settings".
const KEY = "zenith-settings";
const DEFAULTS = {
  liveGraph: true, standingsPerf: true, standingsDelta: true, standingsRank: true,
  collegeStandings: true, profileAnalytics: false, ratingCompare: true, solveStreak: true, problemHelper: true, hideTags: true,
  problemRating: true, showTimer: false, timerAutoStart: true, darkMode: false, problemFilter: true, friendsSubmissions: true, customRun: true, sendToEditor: true,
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
const titleOf = (box) => box.closest("label").querySelector("b").textContent.replace(/Beta$/, "").trim();
// "All on" turns into "All off" once every switch in the section is on.
const updateAllButtons = () => {
  for (const section of document.querySelectorAll("main section")) {
    const button = section.querySelector(".all");
    const inside = [...section.querySelectorAll("input[data-key]")];
    if (button) button.textContent = inside.every((b) => b.checked) ? "All off" : "All on";
  }
};
chrome.storage.local.get([KEY], (stored) => {
  const settings = { ...DEFAULTS, ...(stored[KEY] || {}) };
  const save = (text) => { chrome.storage.local.set({ [KEY]: settings }); updateAllButtons(); saved(text); };
  for (const box of boxes) {
    box.checked = !!settings[box.dataset.key];
    box.addEventListener("change", () => {
      settings[box.dataset.key] = box.checked;
      save(`${titleOf(box)} ${box.checked ? "on" : "off"}`);
    });
  }
  for (const button of document.querySelectorAll(".all")) {
    button.addEventListener("click", () => {
      const section = button.closest("section");
      const inside = [...section.querySelectorAll("input[data-key]")];
      const on = !inside.every((b) => b.checked);
      for (const b of inside) { b.checked = on; settings[b.dataset.key] = on; }
      save(`${section.querySelector("h2").childNodes[1].textContent} all ${on ? "on" : "off"}`);
    });
  }
  updateAllButtons();
});

// Preview card: a sample problem row that follows the switches.
const preview = document.getElementById("preview");
const pv = (id) => document.getElementById(id);
const showPreview = (s) => {
  preview.classList.toggle("dark", !!s.darkMode);
  pv("pv-rating").hidden = !s.problemRating;
  pv("pv-tags").hidden = !!s.hideTags;
  pv("pv-friends").hidden = !s.friendsSubmissions;
  pv("pv-timer").hidden = !s.showTimer;
  pv("pv-streak").hidden = !s.solveStreak;
  pv("pv-editor").hidden = !s.customRun;
};
chrome.storage.local.get([KEY], (stored) => {
  const settings = { ...DEFAULTS, ...(stored[KEY] || {}) };
  showPreview(settings);
  for (const box of boxes) box.addEventListener("change", () => { settings[box.dataset.key] = box.checked; showPreview(settings); });
  for (const button of document.querySelectorAll(".all")) button.addEventListener("click", () => setTimeout(() => {
    for (const b of boxes) settings[b.dataset.key] = b.checked;
    showPreview(settings);
  }, 0));
});

// Search: hides the features that don't match and marks the words that do.
const search = document.getElementById("search");
const count = document.getElementById("count");
const empty = document.getElementById("empty");
const originals = new Map(boxes.map((b) => [b.closest("label"), b.closest("label").querySelector("span").innerHTML]));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const filter = () => {
  const q = search.value.trim().toLowerCase();
  let shown = 0;
  for (const [label, html] of originals) {
    const span = label.querySelector("span");
    span.innerHTML = html;
    const match = !q || span.textContent.toLowerCase().includes(q);
    label.hidden = !match;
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
  for (const section of document.querySelectorAll("main section")) section.hidden = ![...section.querySelectorAll("label")].some((l) => !l.hidden);
  count.textContent = q ? `${shown} of ${originals.size} features` : `${originals.size} features`;
  empty.hidden = shown > 0;
  // The "Manage handles" link is rebuilt with the text, so wire it again.
  const manage = document.getElementById("manage");
  if (manage && !manage.__wired) { manage.__wired = true; manage.addEventListener("click", openTracker); }
};
search.addEventListener("input", filter);
filter();
