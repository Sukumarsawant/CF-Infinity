// Dark mode for every Codeforces page. The whole page is inverted at the root (which keeps fixed
// overlays working), and pictures, graphs and video are turned back so they keep their real colours.
// It runs before the page is drawn, so there's no white flash:
// the last choice is kept in the page's own storage too, read straight away, then checked against
// the extension's settings. A ☾ / ☀ button in the header switches it.
(() => {
  if (window.__zenithTheme) return;
  window.__zenithTheme = true;
  const KEY = "zenith-settings";
  const QUICK = "zenith-dark";
  const root = document.documentElement;

  const css = `
html.zenith-dark { filter: invert(0.92) hue-rotate(180deg); background: #fff !important; }
html.zenith-dark body img, html.zenith-dark body video, html.zenith-dark body canvas, html.zenith-dark body iframe,
html.zenith-dark body svg image, html.zenith-dark body .MathJax_SVG img, html.zenith-dark body [style*="background-image"] { filter: invert(1) hue-rotate(180deg); }
html.zenith-dark .zenith-graph-backdrop { background: rgba(255,255,255,0.45); }
.zenith-theme-btn { border: 1px solid #ccc; background: none; border-radius: 12px; padding: 1px 8px; margin-left: 8px; cursor: pointer; font-size: 12px; line-height: 18px; vertical-align: middle; color: inherit; }
.zenith-theme-btn:hover { border-color: #888; }
`;
  const style = document.createElement("style");
  style.id = "zenith-theme-style";
  style.textContent = css;
  (document.head || root).append(style);

  let dark = false;
  try { dark = localStorage.getItem(QUICK) === "1"; } catch { /* storage blocked */ }
  let button = null;
  const apply = (on) => {
    dark = !!on;
    root.classList.toggle("zenith-dark", dark);
    try { localStorage.setItem(QUICK, dark ? "1" : "0"); } catch { /* ignore */ }
    if (button) {
      button.textContent = dark ? "☀" : "☾";
      button.title = dark ? "Switch Codeforces to light mode" : "Switch Codeforces to dark mode";
      button.setAttribute("aria-label", button.title);
    }
  };
  apply(dark);

  const store = chrome.storage?.local;
  store?.get([KEY], (saved) => apply(!!(saved?.[KEY] || {}).darkMode));
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[KEY]) apply(!!(changes[KEY].newValue || {}).darkMode);
    });
  } catch { /* ignore */ }

  const addButton = () => {
    if (button || document.querySelector(".zenith-theme-btn")) return;
    const spot = document.querySelector(".lang-chooser") || document.querySelector("#header");
    if (!spot) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "zenith-theme-btn";
    button.addEventListener("click", () => {
      apply(!dark);
      store?.get([KEY], (saved) => store.set({ [KEY]: { ...(saved?.[KEY] || {}), darkMode: dark } }));
    });
    const first = spot.querySelector("div") || spot;
    first.append(button);
    apply(dark);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addButton);
  else addButton();
})();
