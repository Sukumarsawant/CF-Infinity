// Problemset picker: a box in Codeforces' own sidebar style, under its "Filter Problems" box. Pick a
// division from a dropdown, then the problem letters (A, B, C…), e.g. only Div 2 B, and how to sort
// (newest, oldest, by rating or by how many solved it). The matching problems replace the rows of
// Codeforces' own problemset table and keep Codeforces' own tag and rating filters.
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
  let pick = { div: "", letters: [], sort: "new", hideSolved: false };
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

  const SORTS = [["new", "Newest first"], ["old", "Oldest first"], ["easy", "Rating: low to high"], ["hard", "Rating: high to low"], ["most", "Most solved"], ["least", "Least solved"]];
  const active = () => pick.div || pick.letters.length || pick.sort !== "new";
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const change = (next) => { pick = next; shown = PAGE; Z.saveStore(STORE, pick); drawBox(); run(); };

  function select(options, value, onChange, label) {
    const s = el("select", "zenith-pselect");
    s.setAttribute("aria-label", label);
    for (const [v, text] of options) {
      const o = el("option", null, text);
      o.value = v;
      if (v === value) o.selected = true;
      s.append(o);
    }
    s.addEventListener("change", () => onChange(s.value));
    return s;
  }

  // A box in Codeforces' own sidebar style, right under its "Filter Problems" box.
  function placeBox() {
    box = el("div", "roundbox sidebox borderTopRound zenith-pfilter");
    const caption = el("div", "caption titled", "→ Pick problems");
    const inner = el("div", "zenith-pbody");
    box.append(caption, inner);
    const captions = [...document.querySelectorAll("#sidebar .caption")];
    const cfFilter = captions.find((c) => /filter problems/i.test(c.textContent))?.closest(".roundbox");
    if (cfFilter) cfFilter.after(box);
    else if (document.querySelector("#sidebar")) document.querySelector("#sidebar").prepend(box);
    else table()?.closest(".datatable")?.before(box);
  }

  function drawBox() {
    if (!box) placeBox();
    const inner = box.querySelector(".zenith-pbody");
    const row = (label, ...content) => {
      const r = el("div", "zenith-prow");
      r.append(el("span", "zenith-plabel", label), ...content);
      return r;
    };
    const divSelect = select([["", "Any"], ...DIVS], pick.div, (v) => change({ ...pick, div: v }), "Division");
    const letters = el("div", "zenith-pletters");
    for (const v of LETTERS) {
      const on = pick.letters.includes(v);
      const b = el("button", `zenith-pchip${on ? " zenith-pchip-on" : ""}`, v);
      b.type = "button";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = `Problem ${v}`;
      b.addEventListener("click", () => change({ ...pick, letters: toggle(pick.letters, v) }));
      letters.append(b);
    }
    const sortSelect = select(SORTS, pick.sort, (v) => change({ ...pick, sort: v }), "Sort by");
    const hide = el("label", "zenith-pcheck");
    const box2 = el("input");
    box2.type = "checkbox";
    box2.checked = pick.hideSolved;
    box2.addEventListener("change", () => change({ ...pick, hideSolved: box2.checked }));
    hide.append(box2, " Hide solved");
    const foot = el("div", "zenith-pfoot");
    foot.append(hide);
    if (active()) {
      const clear = el("a", "zenith-pclear", "Clear");
      clear.href = "#";
      clear.addEventListener("click", (e) => { e.preventDefault(); change({ div: "", letters: [], sort: "new", hideSolved: pick.hideSolved }); });
      foot.append(clear);
    }
    note = el("div", "zenith-pnote");
    inner.replaceChildren(row("Division:", divSelect), row("Problem:", letters), row("Sort:", sortSelect), foot, note);
    box.hidden = !settings.problemFilter;
  }

  function restore() {
    const b = body();
    if (saved && b) { b.replaceChildren(...saved); saved = null; }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.remove("zenith-hidden"));
    if (note) note.textContent = "";
    document.querySelector(".zenith-pmore-row")?.remove();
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
      if (pick.div && (divs[p.contestId] || "other") !== pick.div) return false;
      if (pick.letters.length && !pick.letters.includes(letterOf(p.index))) return false;
      if (pick.hideSolved && me.solved.has(key)) return false;
      if (f.tags.length && !f.tags.every((t) => p.tags.includes(t))) return false;
      if ((f.min || f.max !== Infinity) && !(p.rating >= f.min && p.rating <= f.max)) return false;
      return true;
    });
    const order = { old: (a, b) => a.contestId - b.contestId || a.index.localeCompare(b.index),
      easy: (a, b) => (a.rating || 9999) - (b.rating || 9999), hard: (a, b) => (b.rating || 0) - (a.rating || 0),
      most: (a, b) => (solvedBy.get(`${b.contestId}${b.index}`) || 0) - (solvedBy.get(`${a.contestId}${a.index}`) || 0),
      least: (a, b) => (solvedBy.get(`${a.contestId}${a.index}`) || 0) - (solvedBy.get(`${b.contestId}${b.index}`) || 0) }[pick.sort];
    if (order) list.sort(order);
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
    document.querySelector(".zenith-pmore-row")?.replaceChildren();
    if (!list.length) {
      const tr = el("tr");
      const td = el("td", "left right", "No problems match these filters.");
      td.colSpan = width;
      tr.append(td);
      b.append(tr);
    }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.add("zenith-hidden"));
    note.replaceChildren(`${list.length.toLocaleString()} problem${list.length === 1 ? "" : "s"}`);
    if (list.length > shown) {
      const more = el("button", "zenith-pmore", `Show ${Math.min(PAGE, list.length - shown)} more`);
      more.type = "button";
      more.addEventListener("click", () => { shown += PAGE; draw(list, solvedBy, me); });
      const t2 = table();
      let bottom = document.querySelector(".zenith-pmore-row");
      if (!bottom) { bottom = el("div", "zenith-pmore-row"); t2?.closest(".datatable")?.after(bottom); }
      bottom.replaceChildren(more);
    }
  }

  async function start() {
    if (!table()) return;
    const old = (await Z.loadStore(STORE)) || {};
    pick = { div: "", letters: [], sort: "new", hideSolved: false, ...old };
    if (Array.isArray(old.divs)) { pick.div = old.divs[0] || ""; delete pick.divs; } // earlier versions picked several
    drawBox();
    run();
  }

  Z.loadSettings().then((s) => { settings = s; start(); });
  Z.onSettingsChange((s) => { settings = s; if (box) { box.hidden = !s.problemFilter; run(); } });
})();
