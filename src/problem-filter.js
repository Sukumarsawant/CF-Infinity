// Problemset filters: pick divisions (Div 1, Div 2, Educational…) and problem letters (A, B, C…), in
// any mix, e.g. only Div 2 B, or Div 2 and Div 3 C and D. The matching problems replace the rows of
// Codeforces' own problemset table, newest first, and keep Codeforces' own tag and rating filters.
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.cfApi || document.querySelector(".zenith-pfilter")) return;
  const { el } = Z;
  const STORE = "zenith-problem-filter";
  const CONTESTS = "zenith-contest-divs";
  const DAY = 24 * 3600_000;
  const DIVS = [["1", "Div 1"], ["2", "Div 2"], ["3", "Div 3"], ["4", "Div 4"], ["1+2", "Div 1 + 2"], ["edu", "Educational"], ["other", "Other"]];
  const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I+"];
  const PAGE = 100;

  let settings = Z.SETTINGS_DEFAULTS;
  let pick = { divs: [], letters: [], hideSolved: false };
  let box = null;
  let note = null;
  let shown = PAGE;
  let saved = null; // Codeforces' own rows, to put back

  const table = () => document.querySelector("table.problems");
  const body = () => table()?.tBodies[0] || table();

  Z.divisionOf = (name) => {
    if (/Div\.?\s*1\s*\+\s*Div\.?\s*2|Div\.?\s*1\+2/i.test(name)) return "1+2";
    if (/Educational/i.test(name)) return "edu";
    const m = name.match(/Div\.?\s*([1-4])/i);
    return m ? m[1] : "other";
  };
  const letterOf = (index) => {
    const c = index[0].toUpperCase();
    return c >= "A" && c <= "H" ? c : "I+";
  };

  async function contestDivs() {
    const cached = await Z.loadStore(CONTESTS);
    if (cached && Date.now() - cached.at < DAY) return cached.map;
    const list = await Z.cfApi("contest.list", { gym: false });
    const map = {};
    for (const c of list) map[c.id] = Z.divisionOf(c.name);
    Z.saveStore(CONTESTS, { at: Date.now(), map });
    return map;
  }

  // Codeforces' own filters from the address: tags=dp,1200-1600 and the like.
  function cfFilters() {
    const raw = new URLSearchParams(location.search).get("tags") || "";
    const parts = raw.split(",").map((t) => t.trim()).filter(Boolean);
    let min = 0; let max = Infinity;
    const tags = [];
    for (const t of parts) {
      const r = t.match(/^(\d+)-(\d+)$/);
      if (r) { min = +r[1]; max = +r[2]; } else tags.push(t.toLowerCase());
    }
    return { tags, min, max };
  }

  let solvedCache = null;
  async function myStatus() {
    if (solvedCache) return solvedCache;
    const me = Z.signedInHandle();
    const solved = new Set(); const tried = new Set();
    if (me) {
      try {
        const subs = await Z.cfApi("user.status", { handle: me });
        for (const s of subs) {
          const k = `${s.problem.contestId}${s.problem.index}`;
          if (s.verdict === "OK") solved.add(k); else tried.add(k);
        }
      } catch { /* show without marks */ }
    }
    solvedCache = { solved, tried };
    return solvedCache;
  }

  function chip(label, on, onClick, title) {
    const b = el("button", `zenith-pchip${on ? " zenith-pchip-on" : ""}`, label);
    b.type = "button";
    if (title) b.title = title;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.addEventListener("click", onClick);
    return b;
  }

  const active = () => pick.divs.length || pick.letters.length;
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const change = (next) => { pick = next; shown = PAGE; Z.saveStore(STORE, pick); drawBox(); run(); };

  function drawBox() {
    if (!box) {
      box = el("div", "zenith-pfilter");
      table()?.closest(".datatable")?.before(box);
    }
    const row1 = el("div", "zenith-prow");
    row1.append(el("span", "zenith-plabel", "Division"));
    for (const [v, label] of DIVS) row1.append(chip(label, pick.divs.includes(v), () => change({ ...pick, divs: toggle(pick.divs, v) })));
    const row2 = el("div", "zenith-prow");
    row2.append(el("span", "zenith-plabel", "Problem"));
    for (const v of LETTERS) row2.append(chip(v, pick.letters.includes(v), () => change({ ...pick, letters: toggle(pick.letters, v) })));
    row2.append(chip("Hide solved", pick.hideSolved, () => change({ ...pick, hideSolved: !pick.hideSolved }), "Leave out problems you've already solved"));
    if (active()) {
      const clear = el("button", "zenith-pclear", "Clear");
      clear.type = "button";
      clear.addEventListener("click", () => change({ divs: [], letters: [], hideSolved: pick.hideSolved }));
      row2.append(clear);
    }
    note = el("div", "zenith-pnote");
    box.replaceChildren(row1, row2, note);
    box.hidden = !settings.problemFilter;
  }

  function restore() {
    const b = body();
    if (saved && b) { b.replaceChildren(...saved); saved = null; }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.remove("zenith-hidden"));
    if (note) note.textContent = "";
  }

  // The full problem list is fetched once per page and reused for every change of filter.
  let problemsCache = null;
  const allProblems = () => (problemsCache ||= Z.cfApi("problemset.problems", {}).catch((e) => { problemsCache = null; throw e; }));

  let runId = 0;
  async function run() {
    const id = ++runId;
    if (!settings.problemFilter || !active()) return restore();
    note.textContent = "Loading problems…";
    let problems, stats, divs, me;
    try {
      const [res, d, m] = await Promise.all([allProblems(), contestDivs(), myStatus()]);
      problems = res.problems; stats = res.problemStatistics; divs = d; me = m;
    } catch (error) {
      if (id === runId) note.textContent = `Couldn't load problems: ${error.message}`;
      return;
    }
    if (id !== runId) return;
    const solvedBy = new Map(stats.map((s) => [`${s.contestId}${s.index}`, s.solvedCount]));
    const f = cfFilters();
    const list = problems.filter((p) => {
      const key = `${p.contestId}${p.index}`;
      if (pick.divs.length && !pick.divs.includes(divs[p.contestId] || "other")) return false;
      if (pick.letters.length && !pick.letters.includes(letterOf(p.index))) return false;
      if (pick.hideSolved && me.solved.has(key)) return false;
      if (f.tags.length && !f.tags.every((t) => p.tags.includes(t))) return false;
      if ((f.min || f.max !== Infinity) && !(p.rating >= f.min && p.rating <= f.max)) return false;
      return true;
    });
    draw(list, solvedBy, me);
  }

  function draw(list, solvedBy, me) {
    const t = table();
    const b = body();
    if (!t || !b) return;
    const header = t.rows[0];
    const width = header?.cells.length || 5;
    if (!saved) saved = [...b.children];
    const rows = list.slice(0, shown).map((p, i) => {
      const key = `${p.contestId}${p.index}`;
      const tr = el("tr");
      if (me.solved.has(key)) tr.className = "accepted-problem";
      else if (me.tried.has(key)) tr.className = "rejected-problem";
      const href = `/problemset/problem/${p.contestId}/${p.index}`;
      const id = el("td", "id");
      const a1 = el("a", null, key); a1.href = href; id.append(a1);
      const name = el("td");
      const nameDiv = el("div", null);
      nameDiv.style.float = "left";
      const a2 = el("a", null, p.name); a2.href = href; nameDiv.append(a2);
      const tags = el("div", null);
      tags.style.cssText = "float:right;font-size:1.1rem;padding-top:1px;text-align:right;";
      p.tags.forEach((tag, k) => { if (k) tags.append(", "); const ta = el("a", "notice", tag); ta.href = `/problemset?tags=${encodeURIComponent(tag)}`; tags.append(ta); });
      name.append(nameDiv, tags);
      const cells = [id, name];
      while (cells.length < width - 2) cells.push(el("td", "act"));
      const rating = el("td");
      if (p.rating) { const r = el("span", "ProblemRating", String(p.rating)); rating.append(r); }
      const solved = el("td", null);
      const n = solvedBy.get(key);
      if (n) { const s = el("a", null, `x${n}`); s.href = `/problemset/status/${p.contestId}/problem/${p.index}`; s.title = "Participants solved the problem"; solved.append(s); }
      cells.push(rating, solved);
      cells.slice(0, width).forEach((c, k) => { if (i % 2) c.classList.add("dark"); if (k === 0) c.classList.add("left"); tr.append(c); });
      tr.lastChild.classList.add("right");
      return tr;
    });
    b.replaceChildren(...(header ? [header] : []), ...rows);
    if (!list.length) {
      const tr = el("tr");
      const td = el("td", "left right", "No problems match these filters.");
      td.colSpan = width;
      tr.append(td);
      b.append(tr);
    }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.add("zenith-hidden"));
    note.replaceChildren(`${list.length.toLocaleString()} problem${list.length === 1 ? "" : "s"}, newest first`);
    if (list.length > shown) {
      const more = el("button", "zenith-pclear", `Show ${Math.min(PAGE, list.length - shown)} more`);
      more.type = "button";
      more.addEventListener("click", () => { shown += PAGE; draw(list, solvedBy, me); });
      note.append(" · ", more);
    }
  }

  async function start() {
    if (!table()) return;
    pick = { divs: [], letters: [], hideSolved: false, ...((await Z.loadStore(STORE)) || {}) };
    drawBox();
    run();
  }

  Z.loadSettings().then((s) => { settings = s; start(); });
  Z.onSettingsChange((s) => { settings = s; if (box) { box.hidden = !s.problemFilter; run(); } });
})();
