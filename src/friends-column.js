// Problemset: which of the friends you track solved each problem, as a small stack of round badges at the
// right end of the problem's name cell (the first letter of each handle, overlapping, with "+N" for more),
// and the full list when you hover. It sits inside the name cell, so Codeforces' columns and row heights
// stay exactly as they are. Nothing is added when you track nobody.
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.solvedMap || !Z.trackedHandles || !document.querySelector("table.problems")) return;
  const { el } = Z;
  const COLORS = ["#8b5cf6", "#f97316", "#10b981", "#3b82f6", "#ec4899", "#eab308", "#14b8a6", "#ef4444"];
  const colorOf = (h) => COLORS[[...h].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const table = () => document.querySelector("table.problems");
  const SHOWN = 3;
  let handles = [];
  let solves = new Map(); // "contestId-INDEX" -> [handles who solved it]
  let infos = new Map();
  let observer = null;
  let on = false;
  let pop = null;

  const keyOf = (tr) => {
    const a = tr.querySelector('a[href*="/problemset/problem/"], a[href*="/contest/"][href*="/problem/"]');
    const m = a?.getAttribute("href").match(/\/(?:problemset\/problem|contest)\/(\d+)(?:\/problem)?\/([^/?#]+)/);
    return m ? `${m[1]}-${m[2].toUpperCase()}` : null;
  };

  const badge = (h, cls = "") => {
    const b = el("span", `zenith-fbadge ${cls}`.trim(), h[0].toUpperCase());
    b.style.background = colorOf(h);
    return b;
  };

  function stackFor(who) {
    const wrap = el("span", "zenith-fwrap");
    wrap.dataset.who = who.join(",");
    wrap.title = `Solved by ${who.join(", ")}`;
    for (const h of who.slice(0, SHOWN)) wrap.append(badge(h));
    if (who.length > SHOWN) wrap.append(el("span", "zenith-fbadge zenith-fmore", `+${who.length - SHOWN}`));
    wrap.addEventListener("mouseenter", () => showPop(wrap, who));
    wrap.addEventListener("mouseleave", hidePop);
    return wrap;
  }

  function showPop(anchor, who) {
    hidePop();
    pop = el("div", "zenith-fpop");
    pop.append(el("div", "zenith-fpop-title", "Solved by your friends"));
    for (const h of who) {
      const row = el("div", "zenith-fpop-row");
      row.append(badge(h, "zenith-fpop-badge"), Z.handleLink(h, infos.get(h.toLowerCase())?.rating ?? null));
      pop.append(row);
    }
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = `${window.scrollY + r.bottom + 4}px`;
    pop.style.left = `${Math.max(8, window.scrollX + r.right - pop.offsetWidth)}px`;
  }
  const hidePop = () => { pop?.remove(); pop = null; };

  function paint() {
    const t = table();
    if (!t || !on) return;
    observer?.disconnect();
    for (const tr of t.rows) {
      const k = keyOf(tr);
      if (!k) continue;
      const nameCell = tr.cells[1];
      if (!nameCell) continue;
      const who = solves.get(k) || [];
      const have = nameCell.querySelector(".zenith-fwrap");
      if (have && have.dataset.who === who.join(",")) continue;
      have?.remove();
      // First child, floated right: the badges end up at the far right, with the tags to their left.
      if (who.length) nameCell.prepend(stackFor(who));
    }
    watch();
  }
  function watch() {
    const b = table()?.tBodies[0] || table();
    if (b) observer.observe(b, { childList: true });
  }

  async function load() {
    handles = (await Z.trackedHandles()).filter((h, i, a) => a.findIndex((x) => x.toLowerCase() === h.toLowerCase()) === i);
    if (!handles.length) return;
    on = true;
    observer = new MutationObserver(() => paint());
    paint();
    try { infos = await Z.userInfos(handles); } catch { /* handle colours are optional */ }
    for (const h of handles) {
      try {
        const { solved } = await Z.solvedMap(h);
        for (const k of Object.keys(solved)) { if (!solves.has(k)) solves.set(k, []); solves.get(k).push(h); }
        paint();
      } catch { /* a handle that can't be read is left out */ }
    }
  }

  function teardown() {
    on = false;
    observer?.disconnect();
    hidePop();
    document.querySelectorAll(".zenith-fwrap").forEach((c) => c.remove());
  }
  Z.loadSettings().then((s) => { if (s.friendsSubmissions && s.friendsColumn) load(); });
  Z.onSettingsChange((s) => {
    if (s.friendsSubmissions && s.friendsColumn) { if (!on) { solves = new Map(); load(); } } else if (on) teardown();
  });
})();
