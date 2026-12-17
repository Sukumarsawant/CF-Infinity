// Dark mode for every Codeforces page, built the way Dark Reader's dynamic mode works.
//
// 1. Stylesheets, not elements. Every stylesheet on the page (Codeforces' own and CF Infinity's)
//    is read rule by rule. For each rule that sets a colour, a copy of the rule with only the
//    colour changed goes into an override sheet placed right after the original. The copy has the
//    same selector, so the cascade works exactly as before: whatever won in light mode still wins.
// 2. Colours change by role. A background colour is darkened, text is lightened and borders move
//    to a middle grey, each keeping its hue, using Dark Reader's own formulas and its default
//    palette (background #181a1b, text #e8e6e3). Greys take the palette's tint.
// 3. Inline colours (style="", bgcolor, color, SVG fill and stroke) are mapped the same way and
//    applied through CSS variables, so the page's own attributes are never rewritten.
// 4. Pictures are left alone, except the few that Dark Reader's Codeforces fixes invert: the logo,
//    formulas and the empty cells of the activity heatmap.
// Light mode only switches the override sheets off, so going back is instant.
(() => {
  if (window.__zenithTheme) return;
  window.__zenithTheme = true;
  const KEY = "zenith-settings";
  const QUICK = "zenith-dark";
  const root = document.documentElement;

  // ---- colours (Dark Reader's dynamic-mode formulas) -----------------------------------------
  const NAMED = { black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff", gray: "808080", grey: "808080",
    silver: "c0c0c0", maroon: "800000", navy: "000080", purple: "800080", orange: "ffa500", yellow: "ffff00", lime: "00ff00",
    aqua: "00ffff", cyan: "00ffff", teal: "008080", olive: "808000", fuchsia: "ff00ff", magenta: "ff00ff", brown: "a52a2a",
    darkgreen: "006400", darkred: "8b0000", darkblue: "00008b", darkgray: "a9a9a9", darkgrey: "a9a9a9", lightgray: "d3d3d3",
    lightgrey: "d3d3d3", gainsboro: "dcdcdc", whitesmoke: "f5f5f5", gold: "ffd700", pink: "ffc0cb", violet: "ee82ee",
    indigo: "4b0082", crimson: "dc143c", orangered: "ff4500", dimgray: "696969", dimgrey: "696969", lightblue: "add8e6",
    lightgreen: "90ee90", lightyellow: "ffffe0", ivory: "fffff0", beige: "f5f5dc", linen: "faf0e6", snow: "fffafa",
    aliceblue: "f0f8ff", azure: "f0ffff", honeydew: "f0fff0", mintcream: "f5fffa", ghostwhite: "f8f8ff", lavender: "e6e6fa",
    steelblue: "4682b4", royalblue: "4169e1", dodgerblue: "1e90ff", darkorange: "ff8c00", firebrick: "b22222", tomato: "ff6347",
    seagreen: "2e8b57", forestgreen: "228b22", slategray: "708090", slategrey: "708090", darkslategray: "2f4f4f", tan: "d2b48c" };
  const COLOR_RE = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^()]*\)|\b[a-z]+\b/gi;
  const SKIP_WORDS = new Set(["transparent", "inherit", "initial", "unset", "currentcolor", "none", "auto"]);

  const hexToRgb = (hex) => {
    let h = hex.replace("#", "");
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  };
  const hslToRgb = ({ h, s, l, a }) => {
    if (s === 0) { const v = Math.round(l * 255); return { r: v, g: v, b: v, a }; }
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255), a };
  };
  const num = (s, full) => (s.endsWith("%") ? (parseFloat(s) / 100) * full : parseFloat(s));
  const parseColor = (text) => {
    const v = String(text || "").trim().toLowerCase();
    if (!v) return null;
    if (v[0] === "#") return hexToRgb(v);
    const fn = /^(rgba?|hsla?)\((.*)\)$/.exec(v);
    if (fn) {
      const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
      if (parts.length < 3) return null;
      const a = parts[3] === undefined ? 1 : num(parts[3], 1);
      if (fn[1].startsWith("rgb")) return { r: num(parts[0], 255), g: num(parts[1], 255), b: num(parts[2], 255), a };
      return hslToRgb({ h: ((parseFloat(parts[0]) % 360) + 360) % 360, s: num(parts[1], 1), l: num(parts[2], 1), a });
    }
    return NAMED[v] ? hexToRgb(NAMED[v]) : null;
  };
  const toHsl = ({ r, g, b, a }) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l, a };
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s, l, a };
  };
  const out = (hsl) => {
    const { r, g, b, a } = hslToRgb(hsl);
    if (a >= 1) return "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
    return `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;
  };
  const scale = (x, a1, b1, a2, b2) => ((x - a1) * (b2 - a2)) / (b1 - a1) + a2;
  const BG_POLE = toHsl(hexToRgb("#181a1b"));
  const FG_POLE = toHsl(hexToRgb("#e8e6e3"));

  const bgHsl = ({ h, s, l, a }) => {
    const isBlue = h > 200 && h < 280;
    const neutral = s < 0.12 || (l > 0.8 && isBlue);
    if (l < 0.5) {
      const lx = scale(l, 0, 0.5, 0, 0.4);
      return neutral ? { h: BG_POLE.h, s: BG_POLE.s, l: lx, a } : { h, s, l: lx, a };
    }
    let lx = scale(l, 0.5, 1, 0.4, BG_POLE.l);
    if (neutral) return { h: BG_POLE.h, s: BG_POLE.s, l: lx, a };
    let hx = h;
    if (h > 60 && h < 180) hx = h > 120 ? scale(h, 120, 180, 135, 180) : scale(h, 60, 120, 60, 105);
    if (hx > 40 && hx < 80) lx *= 0.75;
    return { h: hx, s, l: lx, a };
  };
  const fgHsl = ({ h, s, l, a }) => {
    const neutral = l < 0.2 || s < 0.24;
    const isBlue = !neutral && h > 205 && h < 245;
    const hx = isBlue ? scale(h, 205, 245, 205, 220) : h;
    if (l > 0.5) {
      const lx = scale(l, 0.5, 1, 0.55, FG_POLE.l);
      return neutral ? { h: FG_POLE.h, s: FG_POLE.s, l: lx, a } : { h: hx, s, l: lx, a };
    }
    if (neutral) return { h: FG_POLE.h, s: FG_POLE.s, l: scale(l, 0, 0.5, FG_POLE.l, 0.55), a };
    return { h: hx, s, l: scale(l, 0, 0.5, FG_POLE.l, isBlue ? 0.6 : 0.55), a };
  };
  const borderHsl = ({ h, s, l, a }) => {
    const neutral = l < 0.2 || s < 0.24;
    const pole = l < 0.5 ? FG_POLE : BG_POLE;
    return { h: neutral ? pole.h : h, s: neutral ? pole.s : s, l: scale(l, 0, 1, 0.5, 0.2), a };
  };
  const ROLES = { bg: bgHsl, fg: fgHsl, border: borderHsl };
  const cache = new Map();
  const mapColor = (value, role) => {
    const id = role + "|" + value;
    if (cache.has(id)) return cache.get(id);
    const rgb = parseColor(value);
    const result = rgb ? out(ROLES[role](toHsl(rgb))) : null;
    cache.set(id, result);
    return result;
  };
  const firstColor = (value) => (value.match(COLOR_RE) || []).find((t) => !SKIP_WORDS.has(t.toLowerCase()) && parseColor(t)) || "";
  // Replaces every colour inside a value (gradients, shadows), leaving the rest as it is.
  const mapAll = (value, role) => value.replace(COLOR_RE, (token) => (SKIP_WORDS.has(token.toLowerCase()) ? token : mapColor(token, role) || token));
  window.__zenithThemeMath = { parseColor, mapColor, mapAll };

  // Which role a CSS property's colour plays.
  const roleOf = (prop) => {
    if (prop.startsWith("--")) return null;
    if (prop === "background" || prop === "background-color") return "bg";
    if (prop === "background-image") return "gradient";
    if (/shadow$/.test(prop)) return "shadow";
    if (/^(border|outline)(-(top|right|bottom|left))?(-color)?$/.test(prop)) return "border";
    if (/^(color|fill|stroke|caret-color|text-decoration-color|column-rule-color)$/.test(prop)) return "fg";
    if (prop === "stop-color") return "bg";
    return null;
  };
  const GRADIENT_RE = /(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)/g;
  // The declaration that goes into the override sheet for one property, or "" if it needs none.
  const overrideDecl = (prop, value, important) => {
    const role = roleOf(prop);
    if (!role || !value || /var\(/.test(value)) return "";
    const imp = important ? " !important" : "";
    if (role === "gradient") return /gradient\(/.test(value) ? `${prop}: ${mapAll(value, "bg")}${imp}` : "";
    if (role === "shadow") return value === "none" ? "" : `${prop}: ${mapAll(value, "bg")}${imp}`;
    if (prop === "background") {
      // A shorthand: only its colour and gradients change; pictures keep their place.
      const gradients = value.match(GRADIENT_RE);
      const color = firstColor(value.replace(GRADIENT_RE, "").replace(/url\([^)]*\)/g, ""));
      const parts = [];
      if (color) parts.push(`background-color: ${mapColor(color, "bg")}${imp}`);
      if (gradients) parts.push(`background-image: ${mapAll(gradients.join(", "), "bg")}${imp}`);
      return parts.join("; ");
    }
    if (role === "border" && !/color$/.test(prop)) {
      const color = firstColor(value);
      return color ? `${prop}-color: ${mapColor(color, "border")}${imp}` : "";
    }
    if (SKIP_WORDS.has(value.toLowerCase())) return "";
    const mapped = mapColor(value, role);
    return mapped ? `${prop}: ${mapped}${imp}` : "";
  };

  // ---- stylesheets ---------------------------------------------------------------------------
  const isOurs = (el) => (el.id || "").startsWith("zenith-theme");
  const declsOf = (style) => {
    const list = [];
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      const d = overrideDecl(prop, style.getPropertyValue(prop).trim(), style.getPropertyPriority(prop) === "important");
      if (d) list.push(d);
    }
    return list;
  };
  const rewriteRules = (rules) => {
    let text = "";
    for (const rule of rules || []) {
      if (rule.selectorText !== undefined && rule.style) {
        const decls = declsOf(rule.style);
        if (decls.length) text += `${rule.selectorText} { ${decls.join("; ")} }\n`;
      } else if (rule.cssRules && rule.media) {
        const inner = rewriteRules(rule.cssRules);
        if (inner) text += `@media ${rule.media.mediaText} {\n${inner}}\n`;
      } else if (rule.cssRules && rule.conditionText) {
        const inner = rewriteRules(rule.cssRules);
        if (inner) text += `@supports ${rule.conditionText} {\n${inner}}\n`;
      }
    }
    return text;
  };
  // CSS text into rules, through a sheet that is never applied.
  const rulesOfText = (cssText) => {
    try {
      if (typeof CSSStyleSheet === "function" && CSSStyleSheet.prototype.replaceSync) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(cssText.replace(/@import[^;]*;/g, ""));
        return sheet.cssRules;
      }
    } catch { /* fall through */ }
    const probe = document.createElement("style");
    probe.id = "zenith-theme-probe";
    probe.media = "not all";
    probe.textContent = cssText;
    (document.head || root).append(probe);
    const rules = [...(probe.sheet?.cssRules || [])];
    probe.remove();
    return rules;
  };
  // Codeforces serves its stylesheets from another address, which a page script can't read, so the
  // extension's background fetches the text.
  const fetchText = (url) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage({ type: "zenith-fetch-css", url }, (r) => resolve(r?.text || "")); }
    catch { resolve(""); }
  });

  const CACHE_PREFIX = "zenith-dark-css2:"; // bumped when the recolouring changes, so old saved copies are not reused
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith("zenith-dark-css:")) localStorage.removeItem(k); } } catch { /* ignore */ }
  const overrides = new Map(); // source element → its override <style>
  // The plain dark fallback stays until every stylesheet has its copy, so nothing flashes white.
  let pending = 0, domReady = false, fallbackEl = null;
  const settle = () => { if (domReady && pending === 0 && fallbackEl) { fallbackEl.remove(); fallbackEl = null; } };
  let dark = false;
  const placeOverride = (source, text) => {
    let o = overrides.get(source);
    if (!o) {
      o = document.createElement("style");
      o.id = "zenith-theme-for-" + overrides.size;
      o.className = "zenith-theme-override";
      overrides.set(source, o);
    }
    if (o.textContent !== text) o.textContent = text;
    o.media = dark ? (source.media || "all") : "not all";
    if (source.isConnected && source.nextSibling !== o) source.after(o);
    return o;
  };
  // Kept between visits so dark pages draw at once; an older version of the same file is dropped.
  const remember = (href, text) => {
    try {
      const file = href.replace(/\/s\/\d+\//, "/s/*/").split("?")[0];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX) && k !== CACHE_PREFIX + href && k.slice(CACHE_PREFIX.length).replace(/\/s\/\d+\//, "/s/*/").split("?")[0] === file) localStorage.removeItem(k);
      }
      localStorage.setItem(CACHE_PREFIX + href, text);
    } catch { /* storage full or blocked */ }
  };
  const processSheet = async (el) => {
    if (isOurs(el) || el.classList.contains("zenith-theme-override")) return;
    if (el.tagName === "LINK") {
      if (!/(^|\s)stylesheet(\s|$)/i.test(el.rel || "") || !el.href) return;
      if (el.__zenithDone === el.href) return;
      el.__zenithDone = el.href;
      let cached = "";
      try { cached = localStorage.getItem(CACHE_PREFIX + el.href) || ""; } catch { /* ignore */ }
      if (cached) { placeOverride(el, cached); return; }
      let rules = null;
      try { rules = el.sheet?.cssRules || null; } catch { rules = null; } // another address: not readable here
      pending++;
      const text = rules ? rewriteRules(rules) : rewriteRules(rulesOfText(await fetchText(el.href)));
      pending--;
      settle();
      remember(el.href, text);
      placeOverride(el, text);
      return;
    }
    const css = el.textContent;
    if (el.__zenithDone === css) return;
    el.__zenithDone = css;
    let rules = null;
    try { rules = el.sheet?.cssRules ? [...el.sheet.cssRules] : null; } catch { rules = null; }
    placeOverride(el, rewriteRules(rules || rulesOfText(css)));
  };
  const scanSheets = () => {
    for (const el of document.querySelectorAll('style, link[rel~="stylesheet"]')) processSheet(el);
    for (const [source, o] of overrides) if (!source.isConnected) { o.remove(); overrides.delete(source); }
  };

  // ---- inline colours ------------------------------------------------------------------------
  const INLINE = [
    ["background-color", "bg", "bg"], ["color", "fg", "fg"], ["border-top-color", "border", "bdt"],
    ["border-right-color", "border", "bdr"], ["border-bottom-color", "border", "bdb"], ["border-left-color", "border", "bdl"],
    ["fill", "fg", "fill"], ["stroke", "fg", "stroke"], ["stop-color", "bg", "stop"]
  ];
  // The activity heatmaps keep their own greens, as in Dark Reader's Codeforces fixes.
  // The profile charts (bars, tag ring and its legend) are coloured by the dark rules below, not recoloured from their light values.
  const IGNORE_INLINE = "#userActivityGraph rect, .zenith-heatmap rect, .zenith-bar, .zenith-slice, .zenith-tag-item i";
  const inlineRules = INLINE.map(([prop, , short]) =>
    `html.zenith-dark [data-zi-${short}][data-zi-${short}][data-zi-${short}] { ${prop}: var(--zi-${short}) !important; }`).join("\n");
  const SMALL = 32;
  // A filled shape bigger than an icon is a background; a small one or text is drawn like text.
  const fillRole = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === "text" || tag === "tspan") return "fg";
    try {
      const svg = el.ownerSVGElement || el;
      const box = svg.getBoundingClientRect();
      if (box.width * box.height <= SMALL * SMALL) return "fg";
      const own = el.getBoundingClientRect();
      return own.width > SMALL || own.height > SMALL ? "bg" : "fg";
    } catch { return "fg"; }
  };
  const signature = (el) => ["style", "bgcolor", "color", "fill", "stroke"].map((a) => el.getAttribute(a) || "").join("|");
  let inlineBusy = false;
  const processInline = (el) => {
    if (el.nodeType !== 1 || !el.style || el.matches(IGNORE_INLINE)) return;
    // The variables we set change the style attribute too; compare without them.
    const sig = signature(el).replace(/--zi-[a-z]+:[^;]*;?\s*/g, "");
    if (el.__zenithInline === sig) return;
    el.__zenithInline = sig;
    const style = el.style;
    inlineBusy = true;
    for (const [prop, baseRole, short] of INLINE) {
      let v = style.getPropertyValue(prop).trim();
      let role = baseRole;
      if (prop === "background-color" && !v) {
        const attr = el.getAttribute("bgcolor");
        v = attr ? (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(attr) ? "#" + attr : attr) : firstColor(style.getPropertyValue("background") || "");
      }
      if (prop === "color" && !v && el.tagName !== "LINK") v = el.getAttribute("color") || "";
      if (prop === "fill") { v = v || (el instanceof SVGElement ? el.getAttribute("fill") || "" : ""); if (v) role = fillRole(el); }
      if (prop === "stroke") { v = v || el.getAttribute("stroke") || ""; if (/^(line|text)$/i.test(el.tagName)) role = "border"; }
      if (/^border-/.test(prop) && !v) v = firstColor(style.getPropertyValue(prop.replace("-color", "")) || style.getPropertyValue("border") || "");
      const mapped = v && !SKIP_WORDS.has(v.toLowerCase()) && !/var\(/.test(v) ? mapColor(v, role) : null;
      if (mapped) {
        style.setProperty(`--zi-${short}`, mapped);
        el.setAttribute(`data-zi-${short}`, "");
      } else if (el.hasAttribute(`data-zi-${short}`)) {
        style.removeProperty(`--zi-${short}`);
        el.removeAttribute(`data-zi-${short}`);
      }
    }
    inlineBusy = false;
  };
  const INLINE_SEL = "[style], [bgcolor], [color], [fill], [stroke]";
  const scanInline = (top) => {
    if (top.nodeType !== 1) return;
    if (top.matches(INLINE_SEL)) processInline(top);
    for (const el of top.querySelectorAll(INLINE_SEL)) processInline(el);
  };

  // ---- the fixed part ------------------------------------------------------------------------
  // What the browser itself draws (page, text, links, form controls), then Dark Reader's
  // Codeforces fixes: the logo and formulas inverted, the rounded-corner pictures hidden.
  const BG = mapColor("#ffffff", "bg"), FG = mapColor("#000000", "fg");
  const base = `
:where(html.zenith-dark), :where(html.zenith-dark) body { background-color: ${BG}; color: ${FG}; }
html.zenith-dark { color-scheme: dark !important; }
html.zenith-dark body { background-image: none !important; }
tr[data-zenith-hold] { display: none !important; }
:where(html.zenith-dark) a { color: ${mapColor("#0040ff", "fg")}; }
:where(html.zenith-dark) :is(input, textarea, select, button) { background-color: ${BG}; color: ${FG}; border-color: ${mapColor("#4c4c4c", "border")}; }
:where(html.zenith-dark) table { border-color: ${mapColor("#808080", "border")}; }
html.zenith-dark ::placeholder { color: ${mapColor("#a9a9a9", "fg")}; }
html.zenith-dark ::selection { background-color: ${mapColor("#0060d4", "bg")} !important; color: ${mapColor("#ffffff", "fg")} !important; }
html.zenith-dark * { scrollbar-color: ${mapColor("#b0b0b0", "bg")} ${mapColor("#f1f1f1", "bg")}; }
html.zenith-dark :is(#header > div:first-child img, #userActivityGraph rect[data-items=""], .delete-resource-link, .action-link img,
  .non-decorated img[src$="tablesorter-bg.gif"], .tex-formula) { filter: invert(100%) hue-rotate(180deg); }
html.zenith-dark :is(.datatable, .datatable > div, .roundbox) { border-radius: 6px; }
html.zenith-dark :is(.lt, .rt, .lb, .rb, .ilt, .irt, .ilb, .irb, .roundbox-lt, .roundbox-rt, .roundbox-lb, .roundbox-rb) { display: none !important; }
/* Striped table rows (Codeforces marks every other row "dark"): stated here too, so no page can leave them white. */
html.zenith-dark :is(.datatable, table) :is(td, th).dark, html.zenith-dark .datatable .dark { background-color: ${mapColor("#f8f8f8", "bg")}; color: ${FG}; }
html.zenith-dark :is(.backLava, .leftLava) { border-radius: 4.5px; }
html.zenith-dark :is(.backLava, .leftLava, .bottomLava, .cornerLava) { background: ${mapColor("#bebebe", "bg")} !important; }
html.zenith-dark .sidebar-menu ul li { border-color: transparent !important; }
/* Charts (Highcharts): the white outlines of bars and pie slices are too harsh on a dark page. */
html.zenith-dark .highcharts-series :is(path, rect)[data-zi-stroke][data-zi-stroke][data-zi-stroke][data-zi-stroke] { stroke: ${mapColor("#808080", "border")} !important; }
html.zenith-dark .highcharts-pie-series :is(path, rect)[data-zi-stroke][data-zi-stroke][data-zi-stroke][data-zi-stroke] { stroke: ${BG} !important; }
html.zenith-dark .highcharts-container :is(path, rect)[stroke="#ffffff"] { stroke: ${BG}; }
/* CF Infinity profile charts: keep the real rank colours, mute only the light grey bars and the pale tag ring. */
html.zenith-dark .zenith-bar { stroke: ${mapColor("#808080", "border")}; }
html.zenith-dark .zenith-bar[fill="#d3d3d3"] { fill: ${mapColor("#d3d3d3", "bg")}; }
html.zenith-dark .zenith-slice { fill: hsl(var(--h) 55% 50%); stroke: ${BG}; stroke-width: 1.5; }
html.zenith-dark .zenith-tag-item i { background: hsl(var(--h) 55% 50%) !important; border-color: transparent; }
html.zenith-dark .highcharts-tooltip-box, html.zenith-dark .highcharts-tooltip path { fill: ${mapColor("#f7f7f7", "bg")}; stroke: ${mapColor("#808080", "border")}; }
html.zenith-dark :is(.highlighted-row td, .highlighted-row th) { background-color: ${mapColor("rgb(195, 205, 215)", "bg")} !important; }
${inlineRules}
.zenith-theme-btn { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 20px; height: 20px; padding: 0; margin: 0 0 0 6px;
  border: 1px solid #c8c8c8; background: none; border-radius: 50%; cursor: pointer; font-size: 11px; line-height: 1; vertical-align: top; position: relative; top: 1px; color: inherit; }
.zenith-theme-btn:hover { border-color: #888; }
html.zenith-dark .zenith-theme-btn { border-color: #555; }
`;
  const style = document.createElement("style");
  style.id = "zenith-theme-style";
  style.textContent = base;
  // Until the page's own sheets have been read, a plain dark page keeps the screen from flashing white.
  const fallback = document.createElement("style");
  fallback.id = "zenith-theme-fallback";
  fallback.textContent = `html.zenith-dark, html.zenith-dark body { background-color: ${BG} !important; color: ${FG} !important; }`;
  (document.head || root).append(style, fallback);
  fallbackEl = fallback;
  setTimeout(() => { domReady = true; pending = 0; settle(); }, 4000);

  // ---- watching the page ---------------------------------------------------------------------
  let started = false;
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "attributes") { if (!inlineBusy) processInline(r.target); continue; }
      const t = r.type === "characterData" ? r.target.parentNode : r.target;
      if (t && t.nodeType === 1 && t.tagName === "STYLE") { processSheet(t); continue; }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === "STYLE" || n.tagName === "LINK") {
          if (n.tagName === "LINK" && !n.sheet) n.addEventListener("load", () => processSheet(n), { once: true });
          processSheet(n);
          continue;
        }
        scanInline(n);
        for (const s of n.querySelectorAll("style, link[rel~=stylesheet]")) processSheet(s);
      }
    }
  });
  const start = () => {
    if (started) return;
    started = true;
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "bgcolor", "color", "fill", "stroke"] });
    scanSheets();
    const ready = () => { scanSheets(); if (document.body) scanInline(document.body); domReady = true; settle(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true });
    else ready();
    window.addEventListener("load", scanSheets, { once: true });
  };

  // ---- switching -----------------------------------------------------------------------------
  try { dark = localStorage.getItem(QUICK) === "1"; } catch { /* storage blocked */ }
  let button = null;
  const whenReady = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());
  const apply = (on) => {
    dark = !!on;
    root.classList.toggle("zenith-dark", dark);
    try { localStorage.setItem(QUICK, dark ? "1" : "0"); } catch { /* ignore */ }
    for (const [source, o] of overrides) o.media = dark ? (source.media || "all") : "not all";
    if (dark) start();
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

  // Switching restyles the whole page, which locks up a long table for a moment. The rows below the
  // screen sit it out and come back a few per frame. (The button is at the top, so they aren't in view.)
  const switchTo = (on) => {
    const rows = window.scrollY > 10 ? [] : [...document.querySelectorAll("tr")].filter((tr) => !tr.querySelector("tr") && tr.getBoundingClientRect().top > window.innerHeight);
    if (rows.length < 60) { apply(on); return; }
    for (const tr of rows) tr.setAttribute("data-zenith-hold", "");
    apply(on);
    let i = 0;
    const later = (fn) => requestAnimationFrame(() => setTimeout(fn));
    const next = () => {
      for (const tr of rows.slice(i, i + 25)) tr.removeAttribute("data-zenith-hold");
      if ((i += 25) < rows.length) later(next);
    };
    later(next);
    // Frames stop in a background tab; never leave rows hidden.
    setTimeout(() => { for (const tr of rows) tr.removeAttribute("data-zenith-hold"); }, 3000);
  };

  // The button goes on the same line as the language flags, right after them.
  const addButton = () => {
    if (button || document.querySelector(".zenith-theme-btn")) return;
    const spot = document.querySelector(".lang-chooser") || document.querySelector("#header");
    if (!spot) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "zenith-theme-btn";
    button.addEventListener("click", () => {
      switchTo(!dark);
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
