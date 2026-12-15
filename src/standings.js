// Zenith on Codeforces standings pages, in Carrot's layout: three columns at the end of the table.
//   Π   performance: the rating at which this result gives no change
//   Δ   predicted rating change while the contest is running, the official change once it is rated
//   ⮭   while predicted: the change needed to reach the next rank; once rated: the rank change, or N/C
(() => {
  const Z = globalThis.Zenith;
  const match = location.pathname.match(/^\/contest\/(\d+)\/(standings|room\/\d+)/);
  if (!match || !Z || !Z.cfApi) return;
  const contestId = match[1];
  const REFRESH_MS = 120_000;
  const CELL = "zenith-col";
  const ARROW_UP = "⭜";
  const ARROW_DOWN = "⭝";
  const COLUMNS = [
    { key: "standingsPerf", cls: "zenith-col-perf" },
    { key: "standingsDelta", cls: "zenith-col-delta" },
    { key: "standingsRank", cls: "zenith-col-rank" }
  ];
  let result = null; // { rows: Map(handle -> row), final, fetchedAt }
  let settings = Z.SETTINGS_DEFAULTS;
  let timer = null;
  let ageTimer = null;
  let applying = false;

  // Other standings features (friends and college views) reuse this data.
  const listeners = [];
  Z.standingsState = { contestId, standings: null, result: null };
  Z.onStandings = (callback) => { listeners.push(callback); if (Z.standingsState.standings) callback(Z.standingsState); };
  const publish = () => listeners.forEach((cb) => { try { cb(Z.standingsState); } catch (e) { console.warn("Zenith:", e); } });

  Z.loadSettings().then((s) => { settings = s; showColumns(); run(); });
  Z.onSettingsChange((s) => { settings = s; showColumns(); });

  async function run() {
    clearTimeout(timer);
    try {
      const standings = await Z.cfApi("contest.standings", { contestId });
      const contest = standings.contest;
      Z.standingsState.standings = standings;
      publish();
      if (Z.cfUnratedReason(contest, standings.rows)) return; // Carrot adds nothing to unrated contests
      let changes = null;
      if (contest.phase === "FINISHED") {
        try {
          const list = await Z.cfApi("contest.ratingChanges", { contestId });
          if (list.length) changes = list;
        } catch { /* not rated yet */ }
      }
      result = changes ? finalRows(contest, standings.rows, changes) : await predictedRows(contest, standings.rows);
      result.fetchedAt = Date.now();
      Z.standingsState.result = result;
      publish();
      apply();
      if (!result.final) timer = setTimeout(run, REFRESH_MS); // ranks move until ratings are official
    } catch (error) {
      console.warn("Zenith standings:", error.message);
      timer = setTimeout(run, REFRESH_MS);
    }
  }

  async function predictedRows(contest, rows) {
    const rated = await Z.cfRatedList(contestId);
    const contestants = Z.cfContestants(contest, rows, (h) => (rated.has(h.toLowerCase()) ? rated.get(h.toLowerCase()) : null));
    const predictions = Z.predictCodeforces(contestants, true);
    const out = new Map();
    for (const [key, p] of predictions) {
      const rank = Z.rankOf(p.effectiveRating);
      const next = Z.RANK_BANDS[Z.RANK_BANDS.indexOf(rank) + 1] || null;
      out.set(key, {
        delta: p.delta,
        performance: p.performance,
        before: p.effectiveRating,
        rank,
        next,
        needed: next ? rank.to - p.effectiveRating : null
      });
    }
    return { rows: out, final: false };
  }

  // Official changes; performance is computed from the rated contestants with their pre-contest
  // ratings. Codeforces reports 0 for a new account's old rating (contest 1360 onwards); like Carrot,
  // treat that as an unrated 1400.
  function finalRows(contest, rows, changes) {
    const oldRating = new Map(changes.map((c) => [c.handle.toLowerCase(), Number(contestId) >= 1360 && c.oldRating === 0 ? null : c.oldRating]));
    const ratedRows = rows.filter((row) => row.party.participantType === "CONTESTANT" && oldRating.has(row.party.members[0].handle.toLowerCase()));
    const contestants = ratedRows.map((row) => ({
      handle: row.party.members[0].handle,
      points: row.points,
      penalty: row.penalty,
      rating: oldRating.get(row.party.members[0].handle.toLowerCase())
    }));
    const perf = Z.predictCodeforces(contestants, true);
    const out = new Map();
    for (const c of changes) {
      const key = c.handle.toLowerCase();
      const delta = c.newRating - c.oldRating;
      out.set(key, {
        delta,
        performance: perf.get(key)?.performance ?? null,
        before: c.oldRating,
        rank: Z.rankOf(c.oldRating),
        newRank: Z.rankOf(c.newRating)
      });
    }
    return { rows: out, final: true };
  }

  const table = () => document.querySelector("table.standings:not(.zenith-mini-standings)");

  function rowHandle(row) {
    const cell = row.querySelector("td.contestant-cell");
    if (!cell) return null;
    if (/^[*#]/.test(cell.textContent.trim())) return null; // out of competition or virtual
    const links = cell.querySelectorAll('a[href*="/profile/"]');
    if (links.length !== 1) return null; // teams are unrated
    return decodeURIComponent(links[0].getAttribute("href").split("/profile/")[1]);
  }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  // Inline colours, exactly as Carrot sets them, so dark-mode extensions recolour both the same way.
  const grey = (text, title) => { const s = el("span", "small", text); s.title = title; s.style.fontWeight = "bold"; s.style.color = "lightgrey"; return s; };
  const rankSpan = (band) => {
    const s = el("span", band.cls, band.abbr);
    s.title = band.title;
    s.style.verticalAlign = "middle";
    s.style.display = "inline-block"; // lets Codeforces colour an LGM's first letter
    return s;
  };
  const perfSpan = (text, cls, title) => {
    const s = el("span", cls, text);
    if (title) s.title = title;
    s.style.fontWeight = "bold";
    s.style.display = "inline-block";
    return s;
  };
  const deltaSpan = (delta) => {
    const s = el("span", null, delta > 0 ? `+${delta}` : String(delta));
    s.style.fontWeight = "bold";
    s.style.verticalAlign = "middle";
    s.style.color = delta > 0 ? "green" : "gray";
    return s;
  };
  const arrow = (a) => {
    const s = el("span", "small", a);
    s.style.verticalAlign = "middle";
    s.style.paddingLeft = "0.5em";
    s.style.paddingRight = "0.5em";
    return s;
  };

  const bold = (...children) => { const s = el("span"); s.style.fontWeight = "bold"; s.append(...children); return s; };

  function headerCells() {
    const perf = el("th", "top", null);
    perf.append(Object.assign(el("span", null, "Π"), { title: "Performance: the rating at which this result gives no change" }));
    const delta = el("th", "top");
    delta.append(Object.assign(el("span", null, "Δ"), { title: result.final ? "Final rating change" : "Predicted rating change (Carrot method)" }), el("br"), el("span", "small zenith-age", result.final ? "Final" : "Just now"));
    const rank = el("th", "top");
    rank.append(Object.assign(el("span", null, "⮭"), { title: result.final ? "Rank change" : "Rating change needed to rank up" }));
    perf.style.width = "4em";
    delta.style.width = "4.5em";
    rank.style.width = result.final ? "6.5em" : "7.5em";
    return [perf, delta, rank];
  }

  function dataCells(handle, striped, highlighted) {
    const cells = [el("td"), el("td"), el("td")];
    const r = handle && result.rows.get(handle.toLowerCase());
    if (!r) {
      cells.forEach((c) => { if (handle !== undefined) c.append(grey("N/A", "Not applicable")); });
      return cells;
    }
    const [perf, delta, rank] = cells;
    if (r.performance == null) perf.append(grey("…", "Performance not available"));
    else if (r.performance === Infinity) perf.append(perfSpan("∞", null));
    else {
      const band = Z.rankOf(r.performance);
      perf.append(perfSpan(String(r.performance), band.cls, band.title));
    }
    delta.append(deltaSpan(r.delta));
    delta.title = `${r.before} → ${r.before + r.delta}`;
    if (result.final) {
      if (r.rank === r.newRank) rank.append(grey("N/C", "No change"));
      else rank.append(bold(rankSpan(r.rank), arrow(r.delta > 0 ? ARROW_UP : ARROW_DOWN), rankSpan(r.newRank)));
    } else if (!r.next) rank.append(bold(rankSpan(r.rank)));
    else {
      rank.append(bold(deltaSpan(r.needed), arrow(ARROW_UP), rankSpan(r.next)));
      rank.title = `${r.needed} more to reach ${r.next.title}`;
      if (r.delta >= r.needed) {
        if (highlighted) rank.style.setProperty("background-color", "#d1eef2", "important");
        else rank.style.backgroundColor = striped ? "#ebf8eb" : "#f2fff2";
      }
    }
    return cells;
  }

  // The Friends and College views draw the same cells in their own table.
  Z.standingsColumns = {
    header: () => (result ? headerCells() : null),
    cells: (handle, striped) => (result ? dataCells(handle, striped, false) : null),
    classes: COLUMNS.map((c) => c.cls),
    cellClass: CELL,
    refreshVisibility: () => showColumns()
  };

  // Adds the columns; safe to call again when Codeforces redraws the table.
  function apply() {
    const t = table();
    if (!t || !result) return;
    applying = true;
    t.querySelectorAll(`.${CELL}`).forEach((c) => c.remove());
    t.querySelectorAll('[data-zenith-right="1"]').forEach((c) => { c.classList.add("right"); delete c.dataset.zenithRight; });
    const rows = [...t.rows];
    rows.forEach((row, index) => {
      if (!row.cells.length) return;
      const last = row.cells[row.cells.length - 1];
      if (last.classList.contains("right")) { last.classList.remove("right"); last.dataset.zenithRight = "1"; }
      const header = index === 0 || last.tagName === "TH";
      const bottom = index === rows.length - 1 || last.classList.contains("bottom");
      const striped = last.classList.contains("dark");
      const handle = header || bottom ? undefined : rowHandle(row);
      const cells = header ? headerCells() : bottom ? [el("td"), el("td"), el("td")] : dataCells(handle, striped, row.classList.contains("highlighted-row"));
      cells.forEach((cell, i) => {
        cell.classList.add(CELL, COLUMNS[i].cls);
        if (striped) cell.classList.add("dark");
        if (bottom) cell.classList.add("bottom");
        if (i === cells.length - 1) cell.classList.add("right");
      });
      row.append(...cells);
    });
    showColumns();
    applying = false;
    startAgeTimer();
  }

  function showColumns() {
    for (const col of COLUMNS) {
      document.querySelectorAll(`.${col.cls}`).forEach((c) => c.classList.toggle("zenith-hidden", !settings[col.key]));
    }
  }

  // "Just now", "<1m old", "3m old", as in Carrot, so you can tell how fresh the prediction is.
  function startAgeTimer() {
    clearInterval(ageTimer);
    if (!result || result.final) return;
    const tick = () => {
      const label = document.querySelector(".zenith-age");
      if (!label) return;
      const sec = Math.floor((Date.now() - result.fetchedAt) / 1000);
      label.textContent = sec < 30 ? "Just now" : sec < 60 ? "<1m old" : `${Math.floor(sec / 60)}m old`;
    };
    tick();
    ageTimer = setInterval(tick, 1000);
  }

  // Codeforces can redraw the standings table (auto refresh); put the columns back when it does.
  const holder = document.querySelector(".datatable") || document.body;
  new MutationObserver(() => {
    if (applying) return;
    const t = table();
    if (t && result && !t.querySelector(`.${CELL}`)) apply();
  }).observe(holder, { childList: true, subtree: true });
})();
