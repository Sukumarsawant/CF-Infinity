// Zenith rating comparison: adds other users' rating histories to the official rating graph on a
// Codeforces profile. The graph keeps its own look, zoom and tooltips; Zenith only inserts lines.
//
// This file runs in the page's own world ("world": "MAIN"), because the official graph is a Flot plot
// that only page scripts can reach. It cannot use chrome.* APIs, so profile.js (the extension side)
// switches it on by setting data-zenith-compare="on" on <html>.
(() => {
  if (window.__zenithCompare) return;
  window.__zenithCompare = true;

  const match = location.pathname.match(/^\/profile\/([^/?#]+)/);
  if (!match) return;
  const owner = decodeURIComponent(match[1]);
  const STORE_KEY = "zenith-compare-handles";
  const COLORS = ["#1f77b4", "#d62728", "#9467bd", "#17becf", "#8c564b", "#e377c2", "#2ca02c", "#ff7f0e"];
  const MAX_USERS = 8;
  const NO_SELF_KEY = "zenith-compare-no-self";
  // You, on someone else's profile: added to their graph by itself unless you removed yourself once.
  const signedIn = () => {
    const link = document.querySelector('#header a[href^="/profile/"], .lang-chooser a[href^="/profile/"]');
    return link ? decodeURIComponent(link.getAttribute("href").split("/profile/")[1] || "") : "";
  };
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  const RANKS = [
    [3000, "legendary grandmaster"], [2600, "international grandmaster"], [2400, "grandmaster"],
    [2300, "international master"], [2100, "master"], [1900, "candidate master"], [1600, "expert"],
    [1400, "specialist"], [1200, "pupil"], [-Infinity, "newbie"]
  ];
  const rankTitle = (r) => RANKS.find(([from]) => r >= from)[1];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const state = {
    handles: [], // [{ handle, color }] as saved; may hold this profile's owner, who is not drawn twice
    self: null, // { handle, color } for you, when added by itself
    history: new Map(), // lower-case handle -> [{ t, rating, delta, rank, contest, contestId }]
    baseCount: null, // how many series the official graph had
    baseYaxis: null, // the official graph's own y range
    busy: false
  };

  const placeholder = () => document.getElementById("usersRatingGraphPlaceholder");
  const jq = () => window.jQuery || window.$;
  const plotOf = () => {
    const $ = jq();
    const el = placeholder();
    return $ && el ? $(el).data("plot") : null;
  };

  // What this graph compares: the saved list without the profile's owner, plus you.
  function shown() {
    const list = state.handles.filter((h) => !same(h.handle, owner));
    return state.self && !list.some((h) => same(h.handle, state.self.handle)) ? [state.self, ...list] : list;
  }

  function enabled() { return document.documentElement.dataset.zenithCompare === "on"; }

  function start() {
    if (!enabled()) return stop();
    if (!placeholder() || document.getElementById("zenith-compare")) return;
    let tries = 0;
    const wait = () => {
      if (plotOf() && jq()?.plot) return init();
      if (++tries < 40) setTimeout(wait, 250);
    };
    wait();
  }

  // Switched off on the settings page: take the row away and draw the official graph on its own again.
  function stop() {
    const box = document.getElementById("zenith-compare");
    if (!box) return;
    setExpanded(false);
    box.remove();
    const saved = state.handles, self = state.self;
    state.handles = []; state.self = null;
    try { redraw(); } catch { /* the graph may already be gone */ }
    state.handles = saved; state.self = self;
    document.querySelectorAll(".zenith-compare-tip").forEach((t) => { t.hidden = true; });
  }

  function init() {
    buildUi();
    if (!state.hooked) { wrapPlot(); unhookTooltips(); state.hooked = true; }
    try { state.handles = (JSON.parse(localStorage.getItem(STORE_KEY) || "[]") || []).filter((h) => h && h.handle); } catch { state.handles = []; }
    state.handles = state.handles.slice(0, MAX_USERS);
    const me = signedIn();
    let noSelf = false;
    try { noSelf = !!localStorage.getItem(NO_SELF_KEY); } catch { /* ignore */ }
    state.self = me && !same(me, owner) && !noSelf ? { handle: me, color: nextColor() } : null;
    renderChips();
    if (shown().length) refresh();
  }

  // ---- UI: one input row above the graph and a chip per compared user.
  function buildUi() {
    const box = document.createElement("div");
    box.id = "zenith-compare";
    box.className = "zenith-compare";
    box.innerHTML = `
      <span class="zenith-compare-label">Compare</span>
      <form class="zenith-compare-form">
        <input type="text" placeholder="Handles, e.g. tourist, jiangly" autocomplete="off" spellcheck="false">
        <button type="submit">Add</button>
      </form>
      <span class="zenith-compare-chips"></span>
      <span class="zenith-compare-msg"></span>
      <button type="button" class="zenith-compare-expand" title="Show the graph larger (Esc to close)" aria-label="Show the graph larger">⤢</button>`;
    const anchor = placeholder();
    // The row clears the floats around the graph (the zoom hint, "Only rated"). Make the graph's own box a
    // block of its own first, so clearing never reaches the page's sidebar and pushes the row far down.
    anchor.parentNode.style.display = "flow-root";
    anchor.parentNode.insertBefore(box, anchor);
    if (!state.observed) { state.observed = true; new MutationObserver(keepRowInPlace).observe(anchor.parentNode, { childList: true }); }
    box.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const input = box.querySelector("input");
      const asked = input.value.split(/[\s,;]+/).map((h) => h.trim()).filter(Boolean);
      input.value = "";
      add(asked);
    });
    box.querySelector(".zenith-compare-expand").addEventListener("click", () => setExpanded(!state.expanded));
    box.querySelector(".zenith-compare-chips").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-remove]");
      if (!button) return;
      const gone = button.dataset.remove;
      if (same(gone, signedIn())) { state.self = null; try { localStorage.setItem(NO_SELF_KEY, "1"); } catch { /* ignore */ } }
      state.handles = state.handles.filter((h) => h.handle !== gone);
      save();
      renderChips();
      redraw();
    });
  }

  // Expand: the graph's box floats over the page, larger, until Close or Esc.
  function setExpanded(on) {
    const anchor = placeholder();
    const plot = plotOf();
    if (!anchor || !plot) return;
    const holder = anchor.parentNode;
    const button = document.querySelector("#zenith-compare .zenith-compare-expand");
    if (on && !state.expanded) {
      state.size = { width: anchor.style.width, height: anchor.style.height };
      let bg = getComputedStyle(document.body).backgroundColor;
      if (!bg || bg === "transparent" || /rgba\([^)]*,\s*0\)$/.test(bg)) bg = "#fff";
      holder.style.setProperty("--zenith-expand-bg", bg);
      holder.classList.add("zenith-graph-expanded");
      const backdrop = document.createElement("div");
      backdrop.className = "zenith-graph-backdrop";
      backdrop.addEventListener("click", () => setExpanded(false));
      document.body.append(backdrop);
      anchor.style.width = `${Math.round(window.innerWidth * 0.88)}px`;
      anchor.style.height = `${Math.round(window.innerHeight * 0.72)}px`;
      state.onKey = (e) => { if (e.key === "Escape") setExpanded(false); };
      document.addEventListener("keydown", state.onKey);
    } else if (!on && state.expanded) {
      holder.classList.remove("zenith-graph-expanded");
      document.querySelectorAll(".zenith-graph-backdrop").forEach((b) => b.remove());
      anchor.style.width = state.size.width;
      anchor.style.height = state.size.height;
      document.removeEventListener("keydown", state.onKey);
    } else return;
    state.expanded = on;
    if (button) { button.textContent = on ? "✕" : "⤢"; button.title = on ? "Close (Esc)" : "Show the graph larger (Esc to close)"; }
    state.busy = true;
    try { if (plot.resize) plot.resize(); plot.setupGrid(); plot.draw(); } finally { state.busy = false; }
  }

  // Codeforces moves things around the graph when you zoom by clicking, so put the row back right above it.
  function keepRowInPlace() {
    const box = document.getElementById("zenith-compare");
    const anchor = placeholder();
    if (box && anchor && box.nextElementSibling !== anchor) anchor.parentNode.insertBefore(box, anchor);
  }

  function message(text) {
    const el = document.querySelector("#zenith-compare .zenith-compare-msg");
    if (el) el.textContent = text || "";
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.handles)); } catch { /* ignore */ }
  }

  function nextColor() {
    const used = new Set(state.handles.map((h) => h.color));
    return COLORS.find((c) => !used.has(c)) || COLORS[state.handles.length % COLORS.length];
  }

  function renderChips() {
    const holder = document.querySelector("#zenith-compare .zenith-compare-chips");
    if (!holder) return;
    holder.innerHTML = shown().map((h) => `<span class="zenith-compare-chip" style="border-color:${h.color}">`
      + `<i style="background:${h.color}"></i><a href="/profile/${encodeURIComponent(h.handle)}">${esc(h.handle)}</a>`
      + `<button type="button" data-remove="${esc(h.handle)}" title="Remove ${esc(h.handle)}">×</button></span>`).join("");
  }

  async function add(asked) {
    message("");
    if (asked.some((h) => same(h, signedIn()))) { try { localStorage.removeItem(NO_SELF_KEY); } catch { /* ignore */ } }
    const have = new Set([owner.toLowerCase(), ...shown().map((h) => h.handle.toLowerCase())]);
    const fresh = [];
    for (const h of asked) if (!have.has(h.toLowerCase())) { have.add(h.toLowerCase()); fresh.push(h); }
    if (!fresh.length) { message("Already on the graph."); return; }
    const room = MAX_USERS - shown().length;
    if (room <= 0) { message(`Up to ${MAX_USERS} users at a time.`); return; }
    const missing = [];
    for (const handle of fresh.slice(0, room)) {
      message(`Loading ${handle}…`);
      try {
        const rows = await history(handle);
        state.handles.push({ handle: rows.handle, color: nextColor() });
      } catch (error) {
        missing.push(`${handle} (${error.message})`);
      }
    }
    save();
    renderChips();
    redraw();
    message(missing.length ? `Couldn't add ${missing.join(", ")}.` : fresh.length > room ? `Up to ${MAX_USERS} users at a time.` : "");
  }

  // ---- Data: user.rating, cached for the page's lifetime. Calls are spaced out to respect the API limit.
  let lastCall = 0;
  async function api(method, params) {
    const wait = lastCall + 2100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    const url = `/api/${method}?${new URLSearchParams(params)}`;
    const response = await fetch(url, { credentials: "omit" });
    const data = await response.json().catch(() => null);
    if (!data) throw new Error(`HTTP ${response.status}`);
    if (data.status !== "OK") throw new Error(/not found/i.test(data.comment || "") ? "no such handle" : data.comment || "API error");
    return data.result;
  }

  async function history(handle) {
    const key = handle.toLowerCase();
    if (state.history.has(key)) return state.history.get(key);
    const result = await api("user.rating", { handle });
    const rows = result.map((r) => ({
      t: r.ratingUpdateTimeSeconds * 1000,
      rating: r.newRating,
      delta: r.newRating - r.oldRating,
      rank: r.rank,
      contest: r.contestName,
      contestId: r.contestId
    }));
    rows.handle = result[0]?.handle || handle;
    if (!rows.length) throw new Error("no rated contests");
    state.history.set(key, rows);
    return rows;
  }

  async function refresh() {
    message("Loading…");
    const failed = [];
    // A handle that can't be read now (busy API, no connection) stays on your list for next time.
    for (const h of shown()) {
      try { await history(h.handle); } catch { failed.push(h.handle); }
    }
    renderChips();
    redraw();
    message(failed.length ? `Couldn't load ${failed.join(", ")}.` : "");
  }

  // ---- Drawing. The official series stay exactly as Codeforces made them; Zenith's lines go underneath them.
  function officialSeries(plot) {
    return plot.getData().filter((series) => !series.zenith);
  }

  function redraw() {
    const plot = plotOf();
    if (!plot) return;
    const base = officialSeries(plot);
    const extra = shown().filter((h) => state.history.has(h.handle.toLowerCase())).map((h) => {
      const rows = state.history.get(h.handle.toLowerCase()) || [];
      return {
        label: h.handle,
        color: h.color,
        data: rows.map((r) => [r.t, r.rating]),
        lines: { show: true, lineWidth: 1.4 },
        points: { show: true, radius: 2, lineWidth: 1, fill: true, fillColor: "#fff" },
        hoverable: true,
        clickable: false,
        shadowSize: 0,
        zenith: h.handle
      };
    });
    fitAxes(plot, base, extra);
    // The chips above the graph already name each colour, so the legend box only covers the lines.
    const legend = plot.getOptions?.().legend;
    if (legend) { if (state.legendShow == null) state.legendShow = legend.show !== false; legend.show = extra.length ? false : state.legendShow; }
    state.busy = true;
    try {
      // Compared lines go first so Flot draws them underneath the profile's own line.
      state.extraCount = extra.length;
      plot.setData([...extra, ...base]);
      plot.setupGrid();
      plot.draw();
    } finally { state.busy = false; }
  }

  // Widen the rating and time ranges so every compared line fits, and shrink back when they're removed.
  function fitAxes(plot, base, extra) {
    const axes = plot.getAxes();
    const yo = axes.yaxis.options;
    const xo = axes.xaxis.options;
    if (!state.baseYaxis) {
      state.baseYaxis = { min: yo.min, max: yo.max, panRange: yo.panRange ? [...yo.panRange] : null };
      state.baseXaxis = { min: xo.min, max: xo.max, panRange: xo.panRange ? [...xo.panRange] : null };
      state.baseTicks = Array.isArray(yo.ticks) ? [...yo.ticks] : null;
    }
    const ys = [];
    const xs = [];
    for (const s of [...base, ...extra]) for (const p of s.data || []) {
      if (!Array.isArray(p) || p[1] == null) continue;
      xs.push(+p[0]);
      ys.push(+p[1]);
    }
    const by = state.baseYaxis;
    const bx = state.baseXaxis;
    if (!extra.length || !ys.length) {
      yo.min = by.min; yo.max = by.max; if (by.panRange) yo.panRange = [...by.panRange];
      xo.min = bx.min; xo.max = bx.max; if (bx.panRange) xo.panRange = [...bx.panRange];
      if (state.baseTicks) yo.ticks = [...state.baseTicks];
      return;
    }
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const yMin = Math.min(by.min ?? lo, Math.floor((lo - 100) / 100) * 100);
    const yMax = Math.max(by.max ?? hi, Math.ceil((hi + 100) / 100) * 100);
    yo.min = yMin; yo.max = yMax;
    // A compared line can be far from the owner's: label the whole range, and drop 2300, which sits on 2400.
    if (state.baseTicks) {
      yo.ticks = [...new Set([0, 400, 800, ...state.baseTicks, 3500, 4000])]
        .filter((v) => v !== 2300 && v >= yMin && v <= yMax).sort((a, b) => a - b);
    }
    if (by.panRange) yo.panRange = [Math.min(by.panRange[0], yMin), Math.max(by.panRange[1], yMax)];
    const day = 86400000;
    const xMin = Math.min(...xs) - 30 * day;
    const xMax = Math.max(...xs) + 30 * day;
    if (bx.min != null) xo.min = Math.min(bx.min, xMin);
    if (bx.max != null) xo.max = Math.max(bx.max, xMax);
    if (bx.panRange) xo.panRange = [Math.min(bx.panRange[0], xMin), Math.max(bx.panRange[1], xMax)];
  }

  // Codeforces redraws the graph when you pick "Only rated" or "All"; put the compared lines back after it.
  function wrapPlot() {
    const $ = jq();
    const original = $.plot;
    if (original.__zenith) return;
    const wrapped = function (target, data, options) {
      const plot = original.apply(this, arguments);
      const el = target && (target.jquery ? target[0] : target);
      if (el === placeholder()) keepRowInPlace();
      if (el === placeholder() && !state.busy && enabled()) {
        state.baseCount = null;
        state.baseYaxis = null;
        setTimeout(() => { if (shown().length) redraw(); }, 0);
      }
      return plot;
    };
    Object.assign(wrapped, original);
    wrapped.__zenith = true;
    $.plot = wrapped;
  }

  // ---- Tooltips. The official tooltip only knows Codeforces' own lines, so hovering a compared line shows
  // Zenith's tooltip instead, and the official one keeps working for the profile's own line.
  function unhookTooltips() {
    const $ = jq();
    const el = placeholder();
    const events = $._data ? $._data(el, "events") : null;
    const official = (events?.plothover || []).map((h) => h.handler);
    $(el).off("plothover");
    const tip = document.createElement("div");
    tip.className = "zenith-compare-tip";
    tip.hidden = true;
    document.body.appendChild(tip);
    $(el).on("plothover", function (event, pos, item) {
      if (item && item.series && item.series.zenith) {
        hideOfficialTip();
        showTip(tip, item, pos);
        return;
      }
      tip.hidden = true;
      // Codeforces' own tooltip looks its contest up by series number, which moved up by the compared lines.
      const theirs = item ? { ...item, seriesIndex: item.seriesIndex - (state.extraCount || 0) } : item;
      for (const handler of official) {
        try { handler.call(this, event, pos, theirs); } catch { /* the official handler failing must not break hovering */ }
      }
    });
    el.addEventListener("mouseleave", () => { tip.hidden = true; });
  }

  function hideOfficialTip() {
    const official = document.getElementById("tooltip");
    if (official) official.remove();
  }

  function showTip(tip, item, pos) {
    const rows = state.history.get(String(item.series.zenith).toLowerCase()) || [];
    const r = rows[item.dataIndex];
    if (!r) { tip.hidden = true; return; }
    const date = new Date(r.t);
    const when = `${date.toLocaleString("en", { month: "short" })}/${String(date.getDate()).padStart(2, "0")}/${date.getFullYear()}`;
    tip.innerHTML = `<b style="color:${item.series.color}">${esc(item.series.zenith)}</b>`
      + `<div>= ${r.rating} (${r.delta >= 0 ? "+" : ""}${r.delta}), ${rankTitle(r.rating)}</div>`
      + `<div>Rank: ${r.rank}</div>`
      + `<div><a href="/contest/${r.contestId}">${esc(r.contest)}</a></div>`
      + `<div>${when}</div>`;
    tip.hidden = false;
    const left = pos.pageX + 14;
    tip.style.left = `${Math.min(left, window.scrollX + document.documentElement.clientWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${pos.pageY + 10}px`;
  }

  // profile.js turns this on once it has read Zenith's settings.
  new MutationObserver(start).observe(document.documentElement, { attributes: true, attributeFilter: ["data-zenith-compare"] });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
