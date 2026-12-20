// Problem ratings, like CF GetRating: shows each problem's difficulty rating on problem pages and in
// problem lists and submission tables (a coloured Rating column), even when Codeforces hides tags (or Zenith does). Ratings come from the Codeforces API's
// problem list, kept for a day.
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.cfApi || document.documentElement.dataset.zenithRating) return;
  document.documentElement.dataset.zenithRating = "1"; // one copy per page, whichever script group loads first
  const RATINGS_KEY = "zenith-problem-ratings";
  const TTL = 24 * 3600_000;
  const marks = [];

  Z.problemRatings = async ({ refresh = false } = {}) => {
    const saved = await Z.loadStore(RATINGS_KEY);
    if (!refresh && saved && Date.now() - saved.at < TTL) return saved.map;
    const res = await Z.cfApi("problemset.problems", {});
    const map = {};
    for (const p of res.problems || []) if (p.rating) map[`${p.contestId}-${p.index}`.toUpperCase()] = p.rating;
    Z.saveStore(RATINGS_KEY, { at: Date.now(), map });
    return map;
  };

  const keyOf = (href) => {
    const m = href.match(/\/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?(\w+)$/);
    return m ? `${m[1]}-${m[2]}`.toUpperCase() : null;
  };

  // The colours Codeforces uses for each rating, as cell backgrounds.
  const COLORS = [[1200, "#cccccc"], [1400, "#77ff77"], [1600, "#77ddbb"], [1900, "#aaaaff"], [2100, "#ff88ff"],
    [2300, "#ffcc88"], [2400, "#ffbb55"], [2600, "#ff7777"], [3000, "#ff3333"], [Infinity, "#aa0000"]];

  // Submission tables (status, "my submissions", a user's submissions): one more column at the right.
  function paintStatus(table, map) {
    if (table.querySelector(".zenith-rating-cell")) return;
    const rows = [...table.rows];
    const ratings = rows.map((row) => {
      const a = row.hasAttribute("data-submission-id") && row.querySelector('td a[href*="/problem/"]');
      return a ? map[keyOf(a.getAttribute("href").replace(/\?.*$/, ""))] : undefined;
    });
    if (!ratings.some(Boolean)) return;
    rows.forEach((row, i) => {
      const last = row.cells[row.cells.length - 1];
      const header = last?.tagName === "TH";
      // A "no items" row spans the table and gets no cell of its own.
      if (!header && !row.hasAttribute("data-submission-id")) return;
      const cell = document.createElement(header ? "th" : "td");
      cell.className = `${last.className} zenith-rating-cell`;
      last.classList.remove("right");
      cell.textContent = header ? "Rating" : ratings[i] || "—";
      if (!header && !ratings[i]) cell.title = "Codeforces hasn't rated this problem yet";
      // Through a class and a variable: Codeforces forces its own colour on your highlighted rows, and an
      // ordinary inline colour loses to that.
      if (ratings[i]) {
        cell.classList.add("zenith-rated");
        cell.style.setProperty("--zenith-rank", COLORS.find(([below]) => ratings[i] < below)[1]);
      }
      row.append(cell);
      marks.push(cell);
    });
  }

  async function start() {
    let map;
    const lists = [...document.querySelectorAll("table.problems")];
    const statuses = [...document.querySelectorAll("table.status-frame-datatable")];
    if (!lists.length && !statuses.length) return;
    try { map = await Z.problemRatings(); } catch { return; }
    for (const table of statuses) paintStatus(table, map);
    // On a problem page the rating sits in the Problem tags box, behind its own reveal (see problem.js).
    for (const table of lists) {
      for (const row of table.querySelectorAll("tr")) {
        const a = row.querySelector('td a[href*="/problem/"]');
        if (!a || row.querySelector(".ProblemRating, .zenith-problem-rating")) continue;
        const rating = map[keyOf(a.getAttribute("href").replace(/\?.*$/, ""))];
        if (!rating) continue;
        const cell = a.closest("td").nextElementSibling || a.closest("td");
        const tag = Z.el("span", "zenith-problem-rating zenith-list-rating", String(rating));
        if (Z.rankOf) tag.classList.add(Z.rankOf(rating).cls);
        // Right after the problem's name: the right side of the cell holds Codeforces' own time and
        // memory limits on contest pages, and a rating floated there lands on top of them.
        const name = cell.querySelector('a[href*="/problem/"]');
        if (name) name.after(tag); else cell.append(tag);
        marks.push(tag);
      }
    }
  }

  Z.loadSettings().then((s) => { if (s.problemRating) start(); });
  Z.onSettingsChange((s) => {
    if (!s.problemRating) { marks.splice(0).forEach((m) => {
      if (m.classList.contains("zenith-rating-cell") && m.classList.contains("right")) m.previousElementSibling?.classList.add("right");
      m.remove();
    }); } else if (!marks.length) start();
  });
})();
