// Zenith settings page, opened by clicking the Zenith icon: switch each feature on or off.
// Settings are saved in chrome.storage.local under "zenith-settings".
const KEY = "zenith-settings";
const DEFAULTS = {
  liveGraph: true, standingsPerf: true, standingsDelta: true, standingsRank: true,
  collegeStandings: true, profileAnalytics: true, ratingCompare: true, solveStreak: true, problemHelper: true, hideTags: true,
  problemRating: true, showTimer: false, timerAutoStart: true, darkMode: false, problemFilter: true, friendsSubmissions: true, customRun: true, sendToEditor: true
};
document.getElementById("version").textContent = `v${chrome.runtime.getManifest().version}`;
document.getElementById("manage").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("tracker/tracker.html") });
});
chrome.storage.local.get([KEY], (saved) => {
  const settings = { ...DEFAULTS, ...(saved[KEY] || {}) };
  for (const box of document.querySelectorAll("input[data-key]")) {
    box.checked = !!settings[box.dataset.key];
    box.addEventListener("change", () => {
      settings[box.dataset.key] = box.checked;
      chrome.storage.local.set({ [KEY]: settings });
    });
  }
});
