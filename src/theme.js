// Dark mode for every Codeforces page, done the way Dark Reader's dynamic mode does it: instead of
// inverting the page (which turns rating colours, graphs and logos into the wrong colours), each
// element's own colours are read and remapped. Light backgrounds become dark and dark text becomes
// light, but every colour keeps its hue, so a green handle stays green, an accepted cell stays green
// and the rating bands stay as they are. Pictures and canvases are left alone; only the Codeforces
// logo is drawn in light colours with the same hues, so CODE reads white on the dark header.
// It starts before the page is drawn so there is no white flash: the last choice is kept in the
// page's own storage too, read straight away, then checked against the extension's settings.
// A ☾ / ☀ button sits right after the language flags.
(() => {
  if (window.__zenithTheme) return;
  window.__zenithTheme = true;
  const KEY = "zenith-settings";
  const QUICK = "zenith-dark";
  const root = document.documentElement;
  const BG = "#181a1b";
  const FG = "#e1ded9";

  const base = `
html.zenith-dark, html.zenith-dark body { background-color: ${BG} !important; color: ${FG} !important; }
html.zenith-dark { color-scheme: dark; }
html.zenith-dark ::selection { background: #1f4e79; color: #fff; }
html.zenith-dark #header > a > img, html.zenith-dark #header img[src*="logo"], html.zenith-dark #header img[src*="sponsored"] {
  filter: invert(1) hue-rotate(180deg) saturate(1.5) brightness(1.3); mix-blend-mode: lighten; }
html.zenith-dark #header > a, html.zenith-dark #header { isolation: auto; }
html.zenith-dark a:not([class]):link { color: #8ab4f8 !important; }
html.zenith-dark a:not([class]):visited { color: #c58af9 !important; }
html.zenith-dark .problems tr.accepted-problem td, html.zenith-dark tr.accepted-problem > td { background-color: #1d3320 !important; }
html.zenith-dark .problems tr.rejected-problem td, html.zenith-dark tr.rejected-problem > td { background-color: #3a1d1d !important; }
html.zenith-dark tr.highlighted-row > td { background-color: #1e3346 !important; }
html.zenith-dark input, html.zenith-dark select, html.zenith-dark textarea { background-color: #202324 !important; color: ${FG} !important; border-color: #4a4f52 !important; }
html.zenith-dark .zenith-theme-btn { border-color: #555; }
.zenith-theme-btn { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 20px; height: 20px; padding: 0; margin: 0 0 0 6px;
  border: 1px solid #c8c8c8; background: none; border-radius: 50%; cursor: pointer; font-size: 11px; line-height: 1; vertical-align: top; position: relative; top: 1px; color: inherit; }
.zenith-theme-btn:hover { border-color: #888; }
`;
  const style = document.createElement("style");
  style.id = "zenith-theme-style";
  style.textContent = base;
  const rules = document.createElement("style");
  rules.id = "zenith-theme-rules";
  (document.head || root).append(style, rules);

  // ---- colour maths --------------------------------------------------------------------------
  const parse = (s) => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s || "");
    return m ? { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a: m[4] === undefined ? 1 : +m[4] } : null;
  };
  const toHsl = ({ r, g, b }) => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s, l };
  };
  const css = ({ h, s, l }, a = 1) => `hsla(${h.toFixed(0)}, ${(s * 100).toFixed(0)}%, ${(l * 100).toFixed(0)}%, ${a})`;
  // Backgrounds: light ones go dark, keeping their hue (a pale green cell becomes a deep green one).
  const darkBg = (c) => {
    const x = toHsl(c);
    if (x.l <= 0.45) return null;
    return css({ h: x.h, s: x.s * 0.55, l: 0.1 + (1 - x.l) * 0.45 }, c.a);
  };
  // Text: dark text goes light; coloured text keeps its hue and gets bright enough to read.
  const lightFg = (c) => {
    const x = toHsl(c);
    if (x.l >= 0.6) return null;
    return css({ h: x.h, s: x.s, l: Math.max(x.l, 0.88 - x.l * 0.5) }, c.a);
  };
  // Borders and grid lines: light grey lines become dark grey ones.
  const darkLine = (c) => {
    const x = toHsl(c);
    if (x.l <= 0.45) return null;
    return css({ h: x.h, s: x.s * 0.5, l: 0.18 + (1 - x.l) * 0.35 }, c.a);
  };
  window.__zenithThemeMath = { parse, darkBg, lightFg, darkLine };

  // ---- applying it ---------------------------------------------------------------------------
  // Each distinct set of colours gets one class with one rule, scoped to html.zenith-dark, so
  // switching back to light is instant and leaves nothing behind.
  const known = new Map();
  let sheet = "";
  let sheetQueued = false;
  const queueSheet = () => {
    if (sheetQueued) return;
    sheetQueued = true;
    queueMicrotask(() => { sheetQueued = false; rules.textContent = sheet; });
  };
  const classFor = (decl) => {
    let name = known.get(decl);
    if (!name) {
      name = "zd" + known.size.toString(36);
      known.set(decl, name);
      sheet += `html.zenith-dark .${name}{${decl}}\n`;
      queueSheet();
    }
    return name;
  };

  const SKIP = new Set(["HTML", "BODY", "HEAD", "SCRIPT", "STYLE", "LINK", "META", "IMG", "CANVAS", "VIDEO", "IFRAME", "BR", "NOSCRIPT", "OBJECT", "EMBED", "INPUT", "SELECT", "TEXTAREA"]);
  const processOne = (el) => {
    if (el.nodeType !== 1 || SKIP.has(el.tagName.toUpperCase()) || el.hasAttribute("data-zd")) return;
    el.setAttribute("data-zd", "");
    const cs = getComputedStyle(el);
    const decl = [];
    if (el instanceof SVGElement) {
      const tag = el.tagName.toLowerCase();
      if (tag === "text" || tag === "tspan") {
        const f = parse(cs.fill);
        const n = f && f.a > 0 && toHsl(f).s < 0.25 ? lightFg(f) : null;
        if (n) decl.push(`fill:${n}!important`);
      } else if (tag === "line" || (tag === "path" && cs.fill === "none")) {
        const s = parse(cs.stroke);
        const n = s && s.a > 0 && toHsl(s).s < 0.2 ? darkLine(s) : null;
        if (n) decl.push(`stroke:${n}!important`);
      }
    } else {
      const bg = parse(cs.backgroundColor);
      if (bg && bg.a > 0) {
        const n = darkBg(bg);
        if (n) decl.push(`background-color:${n}!important`);
      }
      if ((cs.backgroundImage || "").includes("gradient")) decl.push("background-image:none!important");
      const fg = parse(cs.color);
      const parent = el.parentElement;
      // Inherited text needs nothing: it follows its parent's new colour.
      if (fg && (!parent || cs.color !== getComputedStyle(parent).color)) {
        const n = lightFg(fg);
        if (n) decl.push(`color:${n}!important`);
      }
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (parseFloat(cs[`border${side}Width`]) > 0) {
          const b = parse(cs[`border${side}Color`]);
          const n = b && b.a > 0 ? darkLine(b) : null;
          if (n) decl.push(`border-${side.toLowerCase()}-color:${n}!important`);
        }
      }
    }
    if (decl.length) el.classList.add(classFor(decl.join(";")));
  };
  const processTree = (top) => {
    if (top.nodeType !== 1) return;
    processOne(top);
    const all = top.getElementsByTagName("*");
    for (let i = 0; i < all.length; i++) processOne(all[i]);
  };

  let pending = new Set();
  let flushQueued = false;
  const flush = () => {
    flushQueued = false;
    const list = [...pending];
    pending = new Set();
    for (const node of list) if (node.isConnected) processTree(node);
  };
  const observer = new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) pending.add(n);
    if (pending.size && !flushQueued) {
      flushQueued = true;
      (window.requestAnimationFrame || setTimeout)(flush);
    }
  });
  let started = false;
  const start = () => {
    if (started || !document.body) return;
    started = true;
    processTree(document.body);
    observer.observe(document.body, { childList: true, subtree: true });
    // Codeforces' stylesheets can finish loading after the first pass, when many cells still read as
    // transparent. Look again once the page has loaded, at every element that got no colours yet.
    const rescan = () => {
      for (const node of document.querySelectorAll("[data-zd]")) {
        if (node.classList && ![...node.classList].some((c) => /^zd[0-9a-z]+$/.test(c)) && !node.classList.contains("zenith-theme-btn")) node.removeAttribute("data-zd");
      }
      processTree(document.body);
    };
    if (document.readyState === "complete") setTimeout(rescan, 300);
    else window.addEventListener("load", () => setTimeout(rescan, 50), { once: true });
    setTimeout(rescan, 2500);
  };

  // ---- switching -----------------------------------------------------------------------------
  let dark = false;
  try { dark = localStorage.getItem(QUICK) === "1"; } catch { /* storage blocked */ }
  let button = null;
  const whenReady = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());
  const apply = (on) => {
    dark = !!on;
    root.classList.toggle("zenith-dark", dark);
    try { localStorage.setItem(QUICK, dark ? "1" : "0"); } catch { /* ignore */ }
    if (dark) whenReady(start);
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

  // The button goes on the same line as the language flags, right after them.
  const addButton = () => {
    if (button || document.querySelector(".zenith-theme-btn")) return;
    const spot = document.querySelector(".lang-chooser") || document.querySelector("#header");
    if (!spot) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "zenith-theme-btn";
    button.setAttribute("data-zd", "");
    button.addEventListener("click", () => {
      apply(!dark);
      store?.get([KEY], (saved) => store.set({ [KEY]: { ...(saved?.[KEY] || {}), darkMode: dark } }));
    });
    const flags = spot.querySelector("div");
    const lastFlag = flags && [...flags.querySelectorAll("a")].pop();
    if (lastFlag) lastFlag.after(button);
    else (flags || spot).append(button);
    apply(dark);
  };
  whenReady(addButton);
})();
