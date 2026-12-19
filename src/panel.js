// The Zenith sidebar box and chart. The box reuses Codeforces' own "roundbox sidebox" markup, so it
// lines up with the other sidebar boxes and follows whatever theme the page uses.
(() => {
  const Z = (globalThis.Zenith = globalThis.Zenith || {});
  const ROOT_ID = "zenith-live-graph";
  const MIN_WINDOW = 300; // narrowest zoom: 5 minutes

  // Codeforces rank bands, the same colours as the rating graph on a Codeforces profile.
  // `text` is the colour Codeforces uses for a handle of that rank.
  Z.RANK_BANDS = [
    { from: -Infinity, to: 1200, color: "#cccccc", text: "#808080", title: "Newbie", abbr: "N", cls: "user-gray" },
    { from: 1200, to: 1400, color: "#77ff77", text: "#008000", title: "Pupil", abbr: "P", cls: "user-green" },
    { from: 1400, to: 1600, color: "#77ddbb", text: "#03a89e", title: "Specialist", abbr: "S", cls: "user-cyan" },
    { from: 1600, to: 1900, color: "#aaaaff", text: "#0000ff", title: "Expert", abbr: "E", cls: "user-blue" },
    { from: 1900, to: 2100, color: "#ff88ff", text: "#aa00aa", title: "Candidate Master", abbr: "CM", cls: "user-violet" },
    { from: 2100, to: 2300, color: "#ffcc88", text: "#ff8c00", title: "Master", abbr: "M", cls: "user-orange" },
    { from: 2300, to: 2400, color: "#ffbb55", text: "#ff8c00", title: "International Master", abbr: "IM", cls: "user-orange" },
    { from: 2400, to: 2600, color: "#ff7777", text: "#ff0000", title: "Grandmaster", abbr: "GM", cls: "user-red" },
    { from: 2600, to: 3000, color: "#ff3333", text: "#ff0000", title: "International Grandmaster", abbr: "IGM", cls: "user-red" },
    { from: 3000, to: Infinity, color: "#aa0000", text: "#ff0000", title: "Legendary Grandmaster", abbr: "LGM", cls: "user-legendary" }
  ];
  Z.rankOf = (rating) => Z.RANK_BANDS.find((b) => rating >= b.from && rating < b.to);
  Z.MAIN_COLOR = "#e6a800";
  Z.RIVAL_COLORS = ["#1e88e5", "#e53935", "#8e24aa", "#00897b", "#6d4c41"];
  Z.MAX_RIVALS = Z.RIVAL_COLORS.length;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isDarkText = (el) => {
    const m = getComputedStyle(el).color.match(/\d+/g);
    return !m || (Number(m[0]) + Number(m[1]) + Number(m[2])) / 3 < 128;
  };
  // Handle colour that reads on the page: Codeforces' own colours on light pages, the band colours on dark ones.
  Z.handleColor = (el, rating) => {
    if (rating == null) return "";
    const band = Z.rankOf(rating);
    return isDarkText(el) ? band.text : band.color;
  };

  Z.createPanel = function createPanel(opts) {
    if (document.getElementById(ROOT_ID)) return null;
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.className = "roundbox sidebox borderTopRound";
    root.innerHTML = `
      <div class="caption titled">→ Live ratings graph
        <button class="zenith-collapse" type="button" aria-label="Collapse graph" title="Collapse">−</button>
      </div>
      <div class="zenith-body">
        <div class="zenith-top">
          <span class="zenith-who">
            <a id="zenith-handle" class="zenith-handle" href="#"></a>
            <button id="zenith-handle-edit" class="zenith-icon" type="button" title="Track another handle" aria-label="Change handle">✎</button>
            <a id="zenith-login" class="zenith-link" href="#" hidden>Sign in</a>
          </span>
          <button id="zenith-rival-add" class="zenith-pill" type="button" title="Track a rival on the same graph">+ Rival</button>
        </div>
        <form id="zenith-handle-form" class="zenith-form" hidden>
          <input id="zenith-handle-input" type="text" placeholder="Your handle" autocomplete="off" spellcheck="false">
          <button type="submit">Track</button>
        </form>
        <form id="zenith-rival-form" class="zenith-form" hidden>
          <input id="zenith-rival-input" type="text" placeholder="Rival's handle" autocomplete="off" spellcheck="false">
          <button type="submit">Add</button>
        </form>
        <div class="zenith-headline" id="zenith-headline" hidden>
          <span class="zenith-score"><span id="zenith-new" class="zenith-new"></span><span id="zenith-delta" class="zenith-delta"></span></span>
          <span id="zenith-meta" class="zenith-meta"></span>
        </div>
        <div class="zenith-chart-wrap">
          <canvas id="zenith-chart" aria-label="Predicted live rating by contest minute"></canvas>
          <div id="zenith-empty">Loading standings… Big contests take a few seconds.</div>
          <div id="zenith-tip" class="zenith-tip" hidden></div>
          <div class="zenith-zoom-hint">Click on the graph to enable the zoom feature.</div>
          <div class="zenith-zoom">
            <button type="button" data-zoom="in" title="Zoom in">+</button>
            <button type="button" data-zoom="out" title="Zoom out">−</button>
            <button type="button" data-zoom="reset" title="Show the whole contest" hidden>⟲</button>
          </div>
        </div>
        <div id="zenith-rivals" class="zenith-rivals" hidden></div>
        <div id="zenith-msg" class="zenith-msg" hidden></div>
      </div>`;

    const sidebar = document.querySelector(opts.sidebar || "#sidebar");
    if (sidebar) {
      // Sit right under the contest box (the first box), above the rest.
      const first = sidebar.querySelector(":scope > .roundbox");
      if (first) first.after(root);
      else sidebar.prepend(root);
    } else {
      root.classList.add("zenith-wide");
      (document.querySelector("#pageContent, #content") || document.body).prepend(root);
    }

    const $ = (selector) => root.querySelector(selector);
    const canvas = $("#zenith-chart");
    const tip = $("#zenith-tip");
    let chart = null; // { series, duration }
    let view = null; // { t0, t1 } in seconds, or null for the whole contest
    let geometry = null;
    let hoverT = null;

    const render = () => {
      if (!chart) return;
      const duration = chart.duration;
      const v = view || { t0: 0, t1: duration };
      geometry = Z.drawChart(canvas, { series: chart.series, duration, view: v, hoverT });
      $('[data-zoom="reset"]').hidden = !view;
      $('[data-zoom="out"]').disabled = !view;
      $('[data-zoom="in"]').disabled = v.t1 - v.t0 <= MIN_WINDOW + 1 && geometry && geometry.rMax - geometry.rMin <= 31;
      showTip();
    };

    const api = {
      root,
      $,
      setEmpty: (text) => {
        const el = $("#zenith-empty");
        if (text == null) el.hidden = true;
        else { el.hidden = false; el.textContent = text; }
      },
      setMessage: (text) => {
        const el = $("#zenith-msg");
        el.hidden = !text;
        el.textContent = text || "";
      },
      setUser: (handle, rating, { manual = false } = {}) => {
        const link = $("#zenith-handle");
        link.hidden = !handle;
        link.textContent = handle || "";
        link.href = handle ? `/profile/${encodeURIComponent(handle)}` : "#";
        link.style.color = Z.handleColor(link, rating ?? null);
        link.title = handle ? `${rating == null ? "Unrated" : `${Z.rankOf(rating).title}, ${rating}`}${manual ? " · entered by hand" : ""}` : "";
        const login = $("#zenith-login");
        login.hidden = !!handle || !opts.loginUrl;
        if (opts.loginUrl) login.href = opts.loginUrl;
        $("#zenith-handle-edit").title = handle ? "Track another handle" : "Enter a handle";
      },
      setHeadline: (rating, delta, meta = "") => {
        const box = $("#zenith-headline");
        if (rating == null) { box.hidden = true; return; }
        box.hidden = false;
        const band = Z.rankOf(rating);
        const el = $("#zenith-new");
        el.textContent = String(rating);
        el.style.setProperty("--zenith-band", band.color);
        el.title = band.title;
        const d = $("#zenith-delta");
        d.textContent = delta == null ? "" : Z.formatDelta(delta);
        d.className = `zenith-delta ${delta == null ? "" : delta >= 0 ? "zenith-up" : "zenith-down"}`;
        $("#zenith-meta").textContent = meta;
      },
      // rivals: [{ handle, color, rating, delta, note, userRating }]
      setRivals: (rivals) => {
        const el = $("#zenith-rivals");
        el.hidden = !rivals.length;
        el.replaceChildren(...rivals.map((r) => {
          const chip = document.createElement("span");
          chip.className = "zenith-rival";
          chip.style.setProperty("--zenith-series", r.color);
          const name = document.createElement("a");
          name.className = "zenith-rival-name";
          name.href = `/profile/${encodeURIComponent(r.handle)}`;
          name.textContent = r.handle;
          const nameColor = Z.handleColor(el, r.userRating ?? null);
          if (nameColor) name.style.color = nameColor;
          const value = document.createElement("span");
          value.className = "zenith-rival-value";
          if (r.rating != null) {
            value.textContent = `${r.rating} `;
            const d = document.createElement("span");
            d.className = r.delta >= 0 ? "zenith-up" : "zenith-down";
            d.textContent = Z.formatDelta(r.delta);
            value.append(d);
          } else value.textContent = r.note || "";
          const x = document.createElement("button");
          x.type = "button";
          x.className = "zenith-rival-x";
          x.title = `Stop tracking ${r.handle}`;
          x.textContent = "×";
          x.dataset.handle = r.handle;
          chip.append(name, value, x);
          return chip;
        }));
        $("#zenith-rival-add").disabled = rivals.length >= Z.MAX_RIVALS;
      },
      onHandleChange: (callback) => {
        const form = $("#zenith-handle-form");
        $("#zenith-handle-edit").addEventListener("click", () => {
          $("#zenith-rival-form").hidden = true;
          form.hidden = !form.hidden;
          if (!form.hidden) $("#zenith-handle-input").focus();
        });
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          form.hidden = true;
          callback($("#zenith-handle-input").value.trim());
        });
      },
      onRivalAdd: (callback) => {
        const form = $("#zenith-rival-form");
        $("#zenith-rival-add").addEventListener("click", () => {
          $("#zenith-handle-form").hidden = true;
          form.hidden = !form.hidden;
          if (!form.hidden) $("#zenith-rival-input").focus();
        });
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const value = $("#zenith-rival-input").value.trim();
          $("#zenith-rival-input").value = "";
          form.hidden = true;
          if (value) callback(value);
        });
      },
      onRivalRemove: (callback) => {
        $("#zenith-rivals").addEventListener("click", (event) => {
          const button = event.target.closest(".zenith-rival-x");
          if (button) callback(button.dataset.handle);
        });
      },
      // series: [{ name, color, points:[{elapsed, rating, rank?}], main? }]
      draw: (series, duration) => {
        chart = { series: series.filter((s) => s.points.length), duration: Math.max(60, duration) };
        if (view && view.t1 > chart.duration) view = null;
        render();
      }
    };

    // ---- Zoom and pan. Wheel or the +/− buttons zoom around the cursor (or the middle); drag pans;
    // double-click or ⟲ shows the whole contest. The rating axis refits to what is in view.
    // Like the official Codeforces graph (Flot's navigate plugin): the wheel zooms both axes by the same factor
    // around the point under the cursor, and you can never zoom or pan past the whole fitted graph.
    const clampView = (t0, span, r0, rSpan) => {
      const D = chart.duration;
      const fitMin = geometry.fitMin, fitMax = geometry.fitMax, fitSpan = fitMax - fitMin;
      span = Math.min(D, Math.max(MIN_WINDOW, span));
      rSpan = Math.min(fitSpan, Math.max(30, rSpan));
      if (span >= D - 1 && rSpan >= fitSpan - 0.5) return null; // fully zoomed out: back to the fitted view
      t0 = Math.max(0, Math.min(D - span, t0));
      r0 = Math.max(fitMin, Math.min(fitMax - rSpan, r0));
      return { t0, t1: t0 + span, r0, r1: r0 + rSpan };
    };
    const zoomAround = (t, factor, r) => {
      if (!chart || !geometry) return;
      const v = view || { t0: 0, t1: chart.duration };
      const r0 = geometry.rMin, r1 = geometry.rMax;
      const rc = r == null ? (r0 + r1) / 2 : r;
      const span = (v.t1 - v.t0) * factor, rSpan = (r1 - r0) * factor;
      const ratio = (t - v.t0) / (v.t1 - v.t0 || 1), rRatio = (rc - r0) / (r1 - r0 || 1);
      view = clampView(t - span * ratio, span, rc - rSpan * rRatio, rSpan);
      render();
    };
    const timeAt = (clientX) => {
      if (!geometry) return 0;
      const r = canvas.getBoundingClientRect();
      return geometry.t(clientX - r.left);
    };
    const ratingAt = (clientY) => {
      if (!geometry) return null;
      const r = canvas.getBoundingClientRect();
      return geometry.r(clientY - r.top);
    };
    // Codeforces only zooms once you click the graph, so the page still scrolls normally until then.
    let zoomOn = false;
    canvas.addEventListener("click", () => {
      if (zoomOn) return;
      zoomOn = true;
      const hint = root.querySelector(".zenith-zoom-hint");
      if (hint) hint.hidden = true;
    });
    canvas.addEventListener("wheel", (event) => {
      if (!chart || !zoomOn) return;
      event.preventDefault();
      zoomAround(timeAt(event.clientX), event.deltaY < 0 ? 0.8 : 1.25, ratingAt(event.clientY));
    }, { passive: false });
    root.querySelector(".zenith-zoom").addEventListener("click", (event) => {
      const action = event.target.closest("button")?.dataset.zoom;
      if (!action || !chart) return;
      const v = view || { t0: 0, t1: chart.duration };
      if (action === "reset") { view = null; render(); return; }
      else zoomAround((v.t0 + v.t1) / 2, action === "in" ? 0.6 : 1.6);
    });
    canvas.addEventListener("dblclick", () => { view = null; render(); });

    let drag = null;
    canvas.addEventListener("pointerdown", (event) => {
      if (!view || !geometry) return;
      drag = {
        x: event.clientX, y: event.clientY, t0: view.t0, span: view.t1 - view.t0, perPx: (view.t1 - view.t0) / geometry.plotW,
        r0: geometry.rMin, rSpan: geometry.rMax - geometry.rMin, rPerPx: (geometry.rMax - geometry.rMin) / geometry.plotH
      };
      canvas.setPointerCapture?.(event.pointerId);
      canvas.classList.add("zenith-dragging");
    });
    const endDrag = () => { drag = null; canvas.classList.remove("zenith-dragging"); };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    // ---- Hover: a crosshair at the nearest recorded minute and a box listing every line at that minute.
    const valueAt = (points, t) => {
      let found = null;
      for (const p of points) { if (p.elapsed <= t + 0.5) found = p; else break; }
      return found;
    };
    function showTip() {
      if (hoverT == null || !chart || !geometry) { tip.hidden = true; return; }
      const rows = chart.series.map((s) => {
        const p = valueAt(s.points, hoverT);
        if (!p) return "";
        const base = s.points[0].rating;
        const band = Z.rankOf(p.rating);
        const d = p.rating - base;
        return `<div class="zenith-tip-row"><i style="background:${s.color}"></i><span class="zenith-tip-name">${esc(s.name)}</span>`
          + `<b style="background:${band.color}">${p.rating}</b>`
          + `<span class="${d >= 0 ? "zenith-up" : "zenith-down"}">${p.elapsed ? Z.formatDelta(d) : ""}</span>`
          + `<span class="zenith-tip-rank">${p.rank ? `#${p.rank}` : ""}</span></div>`;
      }).join("");
      if (!rows) { tip.hidden = true; return; }
      const minute = Math.round(hoverT / 60);
      tip.innerHTML = `<div class="zenith-tip-head">${minute ? `Minute ${minute}` : "Start"}</div>${rows}`;
      tip.hidden = false;
      const px = geometry.x(hoverT);
      const tw = tip.offsetWidth;
      const left = px + 12 + tw > geometry.width ? px - tw - 12 : px + 12;
      tip.style.left = `${Math.max(0, left)}px`;
      tip.style.top = `${geometry.top}px`;
    }
    const snap = (t) => {
      // The nearest recorded minute on any line, so the crosshair sits on real points.
      let best = null;
      let bestDist = Infinity;
      for (const s of chart.series) for (const p of s.points) {
        const dist = Math.abs(p.elapsed - t);
        if (dist < bestDist) { bestDist = dist; best = p.elapsed; }
      }
      return best;
    };
    canvas.addEventListener("pointermove", (event) => {
      if (!chart || !geometry) return;
      if (drag) {
        const D = chart.duration;
        void D;
        view = clampView(drag.t0 - (event.clientX - drag.x) * drag.perPx, drag.span, drag.r0 + (event.clientY - drag.y) * drag.rPerPx, drag.rSpan) || view;
        hoverT = null;
        render();
        return;
      }
      const t = snap(timeAt(event.clientX));
      if (t !== hoverT) { hoverT = t; render(); }
    });
    canvas.addEventListener("pointerleave", () => {
      endDrag();
      if (hoverT != null) { hoverT = null; render(); }
    });

    // ---- Collapse, persisted.
    const collapse = $(".zenith-collapse");
    const setCollapsed = (collapsed) => {
      root.classList.toggle("zenith-collapsed", collapsed);
      collapse.textContent = collapsed ? "+" : "−";
      collapse.title = collapsed ? "Expand" : "Collapse";
      if (!collapsed) requestAnimationFrame(render);
    };
    Z.load("zenith-collapsed").then((c) => setCollapsed(!!c));
    collapse.addEventListener("click", () => {
      const next = !root.classList.contains("zenith-collapsed");
      setCollapsed(next);
      Z.save("zenith-collapsed", next);
    });
    window.addEventListener("resize", render);
    return api;
  };

  Z.formatDelta = (delta) => (delta >= 0 ? `+${delta}` : String(delta));

  // Storage helpers that never throw (the extension may be reloaded under a live page).
  Z.load = (key) => new Promise((resolve) => {
    try { chrome.storage.local.get([key], (saved) => resolve(saved?.[key])); } catch { resolve(undefined); }
  });
  Z.save = (key, value) => { try { chrome.storage.local.set({ [key]: value }); } catch { /* ignore */ } };

  // Feature switches, set on the Zenith settings page. Every feature is on by default.
  Z.SETTINGS_KEY = "zenith-settings";
  Z.SETTINGS_DEFAULTS = {
    toolbarIcon: "full", // "full" opens the full Settings page, "popup" opens the quick popup
    contestReminders: false, // send browser notifications for scheduled contest reminders (off until enabled)
    liveGraph: true, // live rating graph on the contest page
    standingsPerf: true, // Π column
    standingsDelta: true, // Δ column
    standingsRank: true, // rank-up / rank change column
    collegeStandings: true, // College standings tab in the contest menu
    profileAnalytics: false, // charts on profile pages
    ratingCompare: true, // compare other users on the official rating graph
    solveStreak: true, // solve streak with a fire on profile pages
    problemHelper: true, // timer and solved status on problem pages
    problemRating: true, // problem difficulty rating on problem pages and lists, like CF GetRating
    hideTags: true, // hide problem tags and rating until you ask for them
    customRun: true, // code box under problems that runs through Codeforces' Custom Invocation
    friendsSubmissions: true, // friends who solved the problem, on problem pages
    showTimer: false, // problem timer in the Your progress box (hidden until you ask for it)
    timerAutoStart: true, // start the problem timer by itself on problems you haven't solved
    darkMode: false, // dark theme for Codeforces
    problemFilter: true, // division and problem-letter filters on the problemset
    sendToEditor: true, // "Send to editor" buttons on problem pages
    cphSubmit: false, // submit solutions directly from cph (VS Code), off until you turn it on
    friendsOnline: true, // Friends online box in the right column
    hackStandings: false, // Hack standings tab in the contest menu (off until you turn it on)
    sharingan: false, // problemset box that lists only what one chosen user solved (off until you turn it on)
    friendsColumn: false, // Friends column in the problemset table
    editorFocus: true, // hide Codeforces' right column while the editor is at the side
    hideListTag: true, // hide the "CF Infinity college" tag Codeforces pins on list standings
  };
  Z.loadSettings = async () => ({ ...Z.SETTINGS_DEFAULTS, ...((await Z.load(Z.SETTINGS_KEY)) || {}) });
  Z.onSettingsChange = (callback) => {
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[Z.SETTINGS_KEY]) callback({ ...Z.SETTINGS_DEFAULTS, ...(changes[Z.SETTINGS_KEY].newValue || {}) });
      });
    } catch { /* ignore */ }
  };

  // Rating over contest minutes for one or more lines, drawn over the coloured rank bands.
  // opts: { series, duration, view:{t0,t1}, hoverT }
  Z.drawChart = function drawChart(canvas, opts) {
    const { series, duration } = opts;
    const view = opts.view || { t0: 0, t1: duration };
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(200, rect.width);
    const height = Math.max(160, rect.height || 220);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!series.length) return null;

    const ink = getComputedStyle(canvas).color || "#333";
    const pad = { left: 40, right: 8, top: 8, bottom: 22 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const span = Math.max(1, view.t1 - view.t0);
    const zoomed = span < duration - 1;
    const x = (seconds) => pad.left + ((seconds - view.t0) / span) * plotW;
    const t = (px) => Math.max(view.t0, Math.min(view.t1, view.t0 + ((px - pad.left) / plotW) * span));

    // Rating range: points in view, plus the neighbours just outside so lines entering the view count.
    const inView = [];
    for (const s of series) {
      const pts = s.points;
      pts.forEach((p, i) => {
        const near = (p.elapsed >= view.t0 && p.elapsed <= view.t1)
          || (pts[i + 1] && pts[i + 1].elapsed > view.t0 && p.elapsed < view.t0)
          || (pts[i - 1] && pts[i - 1].elapsed < view.t1 && p.elapsed > view.t1);
        if (near) inView.push(p.rating);
      });
    }
    if (!inView.length) for (const s of series) for (const p of s.points) inView.push(p.rating);
    const margin = zoomed ? 15 : 40;
    let min = Math.floor((Math.min(...inView) - margin) / 25) * 25;
    let max = Math.ceil((Math.max(...inView) + margin) / 25) * 25;
    const minSpan = zoomed ? 75 : 150;
    if (max - min < minSpan) { const mid = (max + min) / 2; min = Math.floor((mid - minSpan / 2) / 25) * 25; max = min + minSpan; }
    const fitMin = min, fitMax = max;
    if (view.r0 != null && view.r1 > view.r0) { min = view.r0; max = view.r1; }
    const y = (rating) => pad.top + ((max - rating) / (max - min)) * plotH;

    // Rank bands.
    ctx.globalAlpha = 0.55;
    for (const band of Z.RANK_BANDS) {
      const top = Math.min(max, band.to);
      const bottom = Math.max(min, band.from);
      if (top <= bottom) continue;
      ctx.fillStyle = band.color;
      ctx.fillRect(pad.left, y(top), plotW, y(bottom) - y(top));
    }
    ctx.globalAlpha = 1;

    // Y labels and grid.
    ctx.font = "11px Verdana, Arial, sans-serif";
    ctx.fillStyle = ink;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const range = max - min;
    const step = range > 800 ? 200 : range > 400 ? 100 : range > 150 ? 50 : range > 60 ? 25 : range > 25 ? 10 : 5;
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, Math.round(y(v)) + 0.5); ctx.lineTo(width - pad.right, Math.round(y(v)) + 0.5); ctx.stroke();
      ctx.fillText(String(v), pad.left - 5, y(v));
    }

    // X labels: round minute steps that fit the current window; the right edge says "N min".
    const m0 = view.t0 / 60;
    const m1 = view.t1 / 60;
    const maxTicks = Math.max(2, Math.floor(plotW / 50));
    const stepMin = [1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 720, 1440].find((st) => (m1 - m0) / st <= maxTicks) || Math.ceil((m1 - m0) / maxTicks);
    ctx.textBaseline = "top";
    const labels = [];
    for (let m = Math.ceil(m0 / stepMin - 1e-9) * stepMin; m < m1 - 0.01; m += stepMin) labels.push(m);
    const endLabel = `${Math.round(m1)} min`;
    const endWidth = ctx.measureText(endLabel).width;
    while (labels.length && x(m1 * 60) - x(labels.at(-1) * 60) < endWidth + ctx.measureText(String(Math.round(labels.at(-1)))).width / 2 + 8) labels.pop();
    labels.forEach((m) => {
      ctx.textAlign = x(m * 60) - pad.left < 12 ? "left" : "center";
      ctx.fillText(String(Math.round(m)), x(m * 60), height - pad.bottom + 5);
    });
    ctx.textAlign = "right";
    ctx.fillText(endLabel, x(view.t1), height - pad.bottom + 5);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.strokeRect(pad.left + 0.5, pad.top + 0.5, plotW, plotH);

    // Lines, clipped to the plot.
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, plotW, plotH);
    ctx.clip();

    const main = series.find((s) => s.main);
    if (main && main.points[0]) {
      // The main handle's starting rating.
      const by = y(main.points[0].rating);
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, Math.round(by) + 0.5); ctx.lineTo(width - pad.right, Math.round(by) + 0.5); ctx.stroke();
    }

    const ordered = [...series.filter((s) => !s.main), ...series.filter((s) => s.main)]; // main line on top
    for (const s of ordered) {
      const pts = s.points;
      const visible = pts.filter((p) => p.elapsed >= view.t0 && p.elapsed <= view.t1).length;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.main ? 2.2 : 1.6;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(x(p.elapsed), y(p.rating)) : ctx.moveTo(x(p.elapsed), y(p.rating))));
      ctx.stroke();
      pts.forEach((p, i) => {
        const last = i === pts.length - 1;
        if (!last && visible > 60) return; // too dense for dots; zoom in to see them
        ctx.beginPath();
        ctx.arc(x(p.elapsed), y(p.rating), last ? (s.main ? 4.5 : 3.5) : s.main ? 2.5 : 2, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = last ? 2.2 : 1.4;
        ctx.strokeStyle = s.color;
        ctx.stroke();
      });
    }

    // Hover crosshair and markers.
    if (opts.hoverT != null) {
      const hx = Math.round(x(opts.hoverT)) + 0.5;
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hx, pad.top); ctx.lineTo(hx, pad.top + plotH); ctx.stroke();
      for (const s of ordered) {
        let p = null;
        for (const q of s.points) { if (q.elapsed <= opts.hoverT + 0.5) p = q; else break; }
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(x(p.elapsed), y(p.rating), s.main ? 6 : 5, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#fff";
        ctx.stroke();
      }
    }
    ctx.restore();
    const r = (py) => max - ((py - pad.top) / plotH) * (max - min);
    return { x, y, t, r, width, height, plotW, plotH, top: pad.top + 2, rMin: min, rMax: max, fitMin, fitMax };
  };
})();
