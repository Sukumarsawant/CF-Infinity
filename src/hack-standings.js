// Hack standings: a "Hack standings" tab in the contest menu (off by default) that ranks the contest's
// hackers. It reads Codeforces' own hack list (contest.hacks) and scores it the way Codeforces does:
// +100 for a successful hack, -50 for an unsuccessful one. Beside the score it counts successful hacks
// per problem, so the problems with weak tests stand out, and it shows the most hacked contestants.
// The tab opens /contest/<id>/standings#hacks and replaces the standings table while it is selected.
(() => {
  const Z = globalThis.Zenith;
  const match = location.pathname.match(/^\/contest\/(\d+)/);
  if (!Z || !Z.loadSettings || !match) return;
  const contestId = match[1];
  const onStandingsPage = /^\/contest\/\d+\/standings\/?$/.test(location.pathname);
  const HASH = "#hacks";
  const PAGE = 100; // hackers shown at a time
  const el = Z.el;
  const OK = "HACK_SUCCESSFUL";
  const BAD = "HACK_UNSUCCESSFUL";

  let enabled = false;
  let data = null; // { hackers, defenders, problems, total, ignored, at }
  let loading = false;
  let error = "";
  let shown = PAGE;
  let ratings = new Map(); // lower-case handle -> rating
  const holder = el("div", "zenith-hacks");
  const isOn = () => enabled && onStandingsPage && location.hash === HASH;
  const nativeTable = () => document.querySelector(".datatable:not(.zenith-hacks-frame) table.standings:not(.zenith-mini-standings)")?.closest(".datatable");
  const lc = (s) => s.toLowerCase();

  // ---- The tab, after Standings and any tabs of ours already next to it.
  function addTab() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu || !/^\/contest\/\d+\/standings/.test(location.pathname)) return; // only shown within the standings
    let li = menu.querySelector(".zenith-hacks-tab");
    if (!enabled) { li?.remove(); return; }
    if (!li) {
      li = document.createElement("li");
      li.className = "zenith-hacks-tab";
      const a = document.createElement("a");
      a.href = `/contest/${contestId}/standings${HASH}`;
      a.textContent = "Hack standings";
      a.addEventListener("click", (event) => {
        if (onStandingsPage) { event.preventDefault(); if (location.hash !== HASH) location.hash = HASH; else render(); }
      });
      li.append(a);
      li.addEventListener("mouseenter", () => moveLava(li));
    }
    const items = [...menu.children].filter((x) => x !== li && !x.classList.contains("backLava"));
    const ours = items.filter((x) => x.classList.contains("zenith-college-tab"));
    const standings = items.find((x) => /\/standings\/?$/.test(x.querySelector("a")?.getAttribute("href") || ""));
    const friends = items.find((x) => /\/standings\/friends/.test(x.querySelector("a")?.getAttribute("href") || ""));
    const after = ours.length ? ours[ours.length - 1] : friends || standings;
    if (after && after.nextElementSibling !== li) after.after(li);
  }

  function moveLava(li) {
    const lava = li.parentElement?.querySelector(".backLava");
    if (!lava) return;
    lava.style.transition = "left 0.25s ease, width 0.25s ease";
    lava.style.left = `${li.offsetLeft}px`;
    lava.style.width = `${li.offsetWidth}px`;
  }

  function markTab() {
    const menu = document.querySelector(".second-level-menu-list");
    const li = menu?.querySelector(".zenith-hacks-tab");
    if (!li) return;
    if (isOn()) {
      const current = [...menu.children].find((x) => x !== li && !x.classList.contains("backLava") && x.classList.contains("current"));
      if (current) { current.dataset.zenithHackWasCurrent = "1"; current.classList.remove("current", "selectedLava"); }
      li.classList.add("current", "selectedLava");
      moveLava(li);
    } else {
      li.classList.remove("current", "selectedLava");
      const back = menu.querySelector('[data-zenith-hack-was-current="1"]');
      menu.querySelectorAll('[data-zenith-hack-was-current="1"]').forEach((x) => { x.classList.add("current", "selectedLava"); delete x.dataset.zenithHackWasCurrent; });
      if (back) moveLava(back);
    }
  }

  // ---- Data: one call lists every hack of the contest.
  const cacheKey = `zenith-hacks-${contestId}`;
  async function load(force) {
    if (loading) return;
    if (!force && data && Date.now() - data.at < 60_000) return;
    loading = true;
    error = "";
    render();
    try {
      if (!force && !data) {
        const saved = await Z.loadStore(cacheKey);
        if (saved && Date.now() - saved.at < 60_000) data = saved;
      }
      if (force || !data || Date.now() - data.at >= 60_000) {
        const hacks = await Z.cfApi("contest.hacks", { contestId });
        data = summarize(hacks);
        Z.saveStore(cacheKey, data);
      }
    } catch (e) {
      error = /not found|has not started|not available|Contest/i.test(e.message) ? "Codeforces has no hacks for this contest yet." : `Couldn't load the hacks: ${e.message}`;
    }
    loading = false;
    render();
    fetchRatings();
  }

  const nameOf = (party) => (party?.members || []).map((m) => m.handle).join(", ") || "?";
  function summarize(hacks) {
    const hackers = new Map();
    const defenders = new Map();
    const problemSet = new Set();
    let ignored = 0;
    for (const h of hacks || []) {
      const index = h.problem?.index || "?";
      const who = nameOf(h.hacker);
      const ok = h.verdict === OK;
      const bad = h.verdict === BAD;
      if (!ok && !bad) { ignored++; continue; } // invalid input, generator errors, hacks still being judged...
      problemSet.add(index);
      const a = hackers.get(who) || { handle: who, ok: 0, bad: 0, byProblem: {}, last: 0 };
      if (ok) { a.ok++; a.byProblem[index] = (a.byProblem[index] || 0) + 1; } else a.bad++;
      a.last = Math.max(a.last, h.creationTimeSeconds || 0);
      hackers.set(who, a);
      if (ok) {
        const d = nameOf(h.defender);
        const b = defenders.get(d) || { handle: d, count: 0 };
        b.count++;
        defenders.set(d, b);
      }
    }
    const list = [...hackers.values()].map((a) => ({ ...a, points: a.ok * 100 - a.bad * 50 }));
    // Same points: fewer failed hacks first, then whoever got there earlier.
    list.sort((x, y) => y.points - x.points || x.bad - y.bad || x.last - y.last);
    const problems = [...problemSet].sort();
    return {
      at: Date.now(),
      hackers: list,
      defenders: [...defenders.values()].sort((x, y) => y.count - x.count).slice(0, 10),
      problems,
      total: { ok: list.reduce((n, a) => n + a.ok, 0), bad: list.reduce((n, a) => n + a.bad, 0) },
      ignored
    };
  }

  // Rating colours for the hackers on screen (profile info is cached for two weeks).
  async function fetchRatings() {
    if (!data || !isOn()) return;
    const handles = [...data.hackers.slice(0, shown).map((a) => a.handle), ...data.defenders.map((d) => d.handle)]
      .flatMap((h) => h.split(", ")).filter((h) => h !== "?" && !ratings.has(lc(h)));
    if (!handles.length) return;
    try {
      const info = await Z.userInfos([...new Set(handles)]);
      for (const [h, v] of info) ratings.set(h, v.rating);
      for (const h of handles) if (!ratings.has(lc(h))) ratings.set(lc(h), null);
      render();
    } catch { /* the names still show, just not coloured */ }
  }

  // ---- Drawing, in the same frame Codeforces puts around its own standings.
  const note = (text) => el("div", "zenith-college-note", text);
  const people = (names) => {
    const span = el("span");
    names.split(", ").forEach((h, i) => {
      if (i) span.append(", ");
      span.append(h === "?" ? "?" : Z.handleLink(h, ratings.get(lc(h)) ?? null));
    });
    return span;
  };

  function frame(title, inner) {
    const box = el("div", "datatable zenith-hacks-frame");
    box.style.cssText = "background-color:#E1E1E1;padding-bottom:3px;";
    for (const c of ["lt", "rt", "lb", "rb"]) box.append(el("div", c, " "));
    const cap = el("div", "zenith-college-caption");
    cap.style.cssText = "padding:4px 0 0 6px;font-size:1.4rem;position:relative;";
    cap.append(...title);
    const body = el("div");
    body.style.cssText = "background-color:white;margin:0.3em 3px 0 3px;position:relative;";
    body.append(el("div", "ilt", " "), el("div", "irt", " "), inner);
    box.append(cap, body);
    return box;
  }

  function table() {
    const t = el("table", "standings zenith-mini-standings zenith-hacks-table");
    const head = el("tr");
    head.append(el("th", "top left", "#"), el("th", "top", "Hacker"), el("th", "top", "Points"), el("th", "top", "Hacks"));
    data.problems.forEach((p) => head.append(el("th", "top", p)));
    head.lastChild.classList.add("right");
    t.append(head);
    const mine = Z.signedInHandle?.();
    data.hackers.slice(0, shown).forEach((a, i) => {
      const tr = el("tr");
      const striped = i % 2 === 1;
      const who = el("td", "contestant-cell");
      who.append(people(a.handle));
      const hacks = el("td");
      hacks.append(el("span", "cell-passed-system-test", `+${a.ok}`), " : ", el("span", "cell-rejected", `-${a.bad}`));
      tr.append(el("td", "left", String(i + 1)), who, el("td", null, String(a.points)), hacks);
      data.problems.forEach((p) => tr.append(el("td", null, a.byProblem[p] ? String(a.byProblem[p]) : "")));
      [...tr.cells].forEach((c) => { if (striped) c.classList.add("dark"); });
      tr.lastChild.classList.add("right");
      if (mine && a.handle.split(", ").some((h) => lc(h) === lc(mine))) tr.classList.add("highlighted-row");
      t.append(tr);
    });
    // Successful hacks per problem: where the weak tests were.
    const foot = el("tr");
    const label = el("td", "bottom");
    label.colSpan = 4;
    label.style.cssText = "text-align:left;padding-left:1em;";
    label.append(el("span", "notice", "Successful hacks on each problem"));
    foot.append(label);
    data.problems.forEach((p) => {
      const n = data.hackers.reduce((s, a) => s + (a.byProblem[p] || 0), 0);
      foot.append(el("td", "bottom smaller", String(n)));
    });
    foot.lastChild.classList.add("right");
    t.append(foot);
    const wrap = el("div", "zenith-college-table");
    wrap.append(t);
    return wrap;
  }

  function sidebar() {
    const box = el("div", "zenith-hacks-defenders");
    box.append(el("b", null, "Most hacked"));
    const list = el("ol");
    data.defenders.forEach((d) => {
      const li = el("li");
      li.append(people(d.handle), ` · ${d.count}`);
      list.append(li);
    });
    if (!data.defenders.length) list.append(el("li", null, "Nobody was hacked."));
    box.append(list);
    return box;
  }

  function render() {
    addTab();
    markTab();
    const native = nativeTable();
    const on = isOn();
    if (native) native.classList.toggle("zenith-hidden", on);
    document.querySelectorAll("div.pagination").forEach((p) => p.classList.toggle("zenith-hidden", on));
    if (on && native && !holder.isConnected) native.parentNode.insertBefore(holder, native);
    else if (on && !holder.isConnected) (document.querySelector("#pageContent") || document.body).append(holder);
    holder.hidden = !on;
    if (!on) return;
    if (!data) {
      load();
      return holder.replaceChildren(note(error || (loading ? "Reading the hacks from Codeforces…" : "Loading…")));
    }
    load();
    if (error && !data.hackers.length) return holder.replaceChildren(note(error));
    if (!data.hackers.length) return holder.replaceChildren(note(data.ignored ? "No hack has been judged yet." : "Nobody has hacked in this contest yet."));
    const refresh = el("button", "zenith-hacks-refresh", loading ? "Refreshing…" : "↻ Refresh");
    refresh.disabled = loading;
    refresh.addEventListener("click", () => load(true));
    const title = [el("b", null, "Hack standings"), ` · ${data.hackers.length} hacker${data.hackers.length === 1 ? "" : "s"}, ${data.total.ok} successful and ${data.total.bad} unsuccessful hacks `, refresh];
    const out = [frame(title, table())];
    if (shown < data.hackers.length) {
      const more = el("button", "zenith-hacks-more", `Show ${Math.min(PAGE, data.hackers.length - shown)} more`);
      more.addEventListener("click", () => { shown += PAGE; render(); fetchRatings(); });
      out.push(more);
    }
    out.push(sidebar(), el("div", "zenith-college-status", "+100 for a successful hack, −50 for an unsuccessful one, as on Codeforces. Updated when you press Refresh, and at most once a minute."));
    holder.replaceChildren(...out);
  }

  window.addEventListener("hashchange", () => { render(); fetchRatings(); });
  window.addEventListener("popstate", () => { render(); fetchRatings(); });
  (async () => {
    const apply = (s) => {
      enabled = !!s.hackStandings;
      render();
      for (const ms of [500, 1500]) setTimeout(() => { addTab(); markTab(); }, ms);
    };
    apply(await Z.loadSettings());
    Z.onSettingsChange(apply);
  })();
})();
