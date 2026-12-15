// College and country standings: tabs in the contest menu, next to Standings. They show only the
// contestants from your own organization (or country), read from your Codeforces profile, with the
// same Π, Δ and ⮭ columns, in Codeforces' own standings frame. You're always in the list: if you took
// part unofficially (virtual or out of competition), your row is built from your submissions.
// They live at /contest/<id>/standings#college and #country, so the page itself is unchanged.
(() => {
  const Z = globalThis.Zenith;
  const match = location.pathname.match(/^\/contest\/(\d+)/);
  if (!Z || !Z.loadSettings || !match) return;
  const contestId = match[1];
  const onStandingsPage = /^\/contest\/\d+\/standings\/?$/.test(location.pathname) && !!Z.onStandings;
  const MODES = {
    college: { hash: "#college", tab: "College standings", field: "org", none: "Your Codeforces profile has no organization. Set one in your profile settings to see college standings.", empty: "Nobody from your college is in these standings yet." },
    country: { hash: "#country", tab: "Country standings", field: "country", none: "Your Codeforces profile has no country. Set one in your profile settings to see country standings.", empty: "Nobody from your country is in these standings yet." }
  };
  const HASH = MODES.college.hash;
  const mode = () => Object.values(MODES).find((m) => m.hash === location.hash) || null;
  const el = Z.el;

  let state = null;
  let settings = Z.SETTINGS_DEFAULTS;
  let mine = null; // { org, country } once known
  let info = null; // Map(handle -> { org, country })
  let myRow = undefined; // your own row when you aren't in the official standings; null if you didn't take part
  let filling = false;
  const holder = el("div", "zenith-college");
  const status = el("div", "zenith-college-status");

  const nativeTable = () => document.querySelector("table.standings:not(.zenith-mini-standings)")?.closest(".datatable");
  const active = () => !!mode() && settings.collegeStandings;

  // ---- The tab, in Codeforces' own contest menu.
  function addTab() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu || menu.querySelector(".zenith-college-tab")) return;
    const items = [...menu.children];
    const standings = items.find((li) => /\/standings\/?$/.test(li.querySelector("a")?.getAttribute("href") || ""));
    let after = items.find((li) => /\/standings\/friends/.test(li.querySelector("a")?.getAttribute("href") || "")) || standings;
    if (!after) return;
    for (const [key, m] of Object.entries(MODES)) {
      const li = document.createElement("li");
      li.className = `zenith-college-tab zenith-${key}-tab`;
      const a = document.createElement("a");
      a.href = `/contest/${contestId}/standings${m.hash}`;
      a.textContent = m.tab;
      li.append(a);
      after.after(li);
      after = li;
      a.addEventListener("click", (event) => {
        if (location.pathname.startsWith(`/contest/${contestId}/standings`)) {
          event.preventDefault();
          location.hash = m.hash;
        }
      });
    }
    if (standings) standings.querySelector("a").addEventListener("click", (event) => {
      if (mode() && /\/standings\/?$/.test(location.pathname)) {
        event.preventDefault();
        history.pushState(null, "", location.pathname + location.search);
        render();
      }
    });
  }

  function markTab() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu) return;
    const tabs = [...menu.querySelectorAll(".zenith-college-tab")];
    const on = active() ? menu.querySelector(`.zenith-${Object.keys(MODES).find((k) => MODES[k] === mode())}-tab`) : null;
    const current = [...menu.children].find((li) => !tabs.includes(li) && li.classList.contains("current"));
    tabs.forEach((t) => { if (t !== on) t.classList.remove("current", "selectedLava"); });
    if (on) {
      if (current) { current.dataset.zenithWasCurrent = "1"; current.classList.remove("current", "selectedLava"); }
      on.classList.add("current", "selectedLava");
    } else {
      menu.querySelectorAll('[data-zenith-was-current="1"]').forEach((li) => { li.classList.add("current", "selectedLava"); delete li.dataset.zenithWasCurrent; });
    }
  }

  // ---- Data: organizations and countries come with the rated list; only unrated newcomers need a lookup.
  async function loadInfo() {
    if (info || !state?.standings) return;
    const rated = await Z.cfRatedList(contestId);
    info = new Map();
    for (const [h, org] of rated.orgs || []) info.set(h, { org, country: rated.countries?.get(h) || "" });
    const me = Z.signedInHandle();
    if (me && !info.has(me.toLowerCase())) {
      const got = await Z.userInfos([me]);
      const u = got.get(me.toLowerCase());
      info.set(me.toLowerCase(), { org: u?.org || "", country: u?.country || "" });
    }
    mine = me ? info.get(me.toLowerCase()) : { org: "", country: "" };
    render();
    fillUnrated();
    loadMyRow();
  }

  async function fillUnrated() {
    if (filling) return;
    filling = true;
    const missing = [...new Set(state.standings.rows.flatMap((r) => r.party.members.map((m) => m.handle)))]
      .filter((h) => !info.has(h.toLowerCase()));
    if (missing.length) {
      try {
        const got = await Z.userInfos(missing, (done, total) => {
          if (active()) status.textContent = `Checking contestants without a rating: ${done} / ${total}`;
        });
        for (const [k, v] of got) info.set(k, { org: v.org || "", country: v.country || "" });
      } catch { /* keep what we have */ }
    }
    status.textContent = "";
    render();
  }

  // You're missing from the official standings when you took part virtually or out of competition.
  // Build your row from your own submissions to this contest, so you always see where you'd stand.
  async function loadMyRow() {
    const me = Z.signedInHandle();
    if (!me || myRow !== undefined) return;
    if (state.standings.rows.some((r) => r.party.members.some((m) => m.handle.toLowerCase() === me.toLowerCase()))) { myRow = null; return; }
    try {
      const subs = await Z.cfApi("contest.status", { contestId, handle: me, from: 1, count: 1000 });
      const mineSubs = subs.filter((x) => x.author?.members?.some((m) => m.handle.toLowerCase() === me.toLowerCase()) && x.author.participantType !== "PRACTICE");
      if (!mineSubs.length) { myRow = null; return render(); }
      const type = mineSubs[0].author.participantType;
      const results = (state.standings.problems || []).map((p) => {
        const list = mineSubs.filter((x) => x.problem.index === p.index).sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds);
        const ok = list.findIndex((x) => x.verdict === "OK");
        const before = (ok < 0 ? list : list.slice(0, ok)).filter((x) => x.verdict !== "COMPILATION_ERROR" && x.verdict !== "TESTING").length;
        return ok < 0 ? { points: 0, rejectedAttemptCount: before } : { points: 1, rejectedAttemptCount: before, bestSubmissionTimeSeconds: list[ok].relativeTimeSeconds };
      });
      const solved = results.filter((r) => r.points > 0).length;
      // Where you'd be: after everyone who solved more, or as many but sooner.
      const penalty = results.reduce((t, r) => t + (r.points > 0 ? Math.floor(r.bestSubmissionTimeSeconds / 60) + 10 * r.rejectedAttemptCount : 0), 0);
      const solvedOf = (row) => (row.problemResults || []).filter((r) => r.points > 0).length;
      const ahead = state.standings.rows.filter((row) => solvedOf(row) > solved || (solvedOf(row) === solved && (row.penalty || 0) < penalty)).length;
      myRow = {
        rank: ahead + 1, unofficial: type === "VIRTUAL" ? "virtual" : "unofficial",
        party: { participantType: type, members: [{ handle: me }] },
        points: solved, penalty, problemResults: results, zenithSolved: true
      };
    } catch { myRow = null; }
    render();
  }

  function render() {
    addTab();
    markTab();
    const native = nativeTable();
    const on = active();
    if (native) native.classList.toggle("zenith-hidden", on);
    if (on && native && !holder.isConnected) native.parentNode.insertBefore(holder, native);
    holder.hidden = !on;
    if (!on) return;
    const m = mode();
    const me = Z.signedInHandle();
    if (!me) return show(note(`Sign in to Codeforces to see your ${m.tab.toLowerCase()}.`));
    if (!state?.standings) return show(note("Loading standings…"));
    if (!info) { loadInfo().catch((error) => show(note(`Couldn't read profiles: ${error.message}`))); return show(note("Reading profiles…")); }
    const want = (mine?.[m.field] || "").toLowerCase();
    if (!want) return show(note(m.none));
    const rows = state.standings.rows.filter((row) => row.party.members.some((x) => (info.get(x.handle.toLowerCase())?.[m.field] || "").toLowerCase() === want));
    if (myRow) {
      const at = rows.findIndex((r) => r.rank >= myRow.rank);
      rows.splice(at < 0 ? rows.length : at, 0, myRow);
    }
    show(frame(mine[m.field], rows.length, table(rows, m)), status);
  }

  const note = (text) => el("div", "zenith-college-note", text);
  const show = (...nodes) => holder.replaceChildren(...nodes);

  // Codeforces' own standings frame (rounded corners, title bar), copied from the page's table, so the
  // view looks like the friends standings; only the table inside is Zenith's.
  function frame(name, n, inner) {
    const native = nativeTable();
    const title = el("div", "zenith-college-caption");
    title.append(el("b", null, name), ` · ${n} contestant${n === 1 ? "" : "s"}`);
    if (!native) { const box = el("div"); box.append(title, inner); return box; }
    const copy = native.cloneNode(true);
    copy.classList.remove("zenith-hidden");
    copy.classList.add("zenith-college-frame");
    const old = copy.querySelector("table.standings");
    old.replaceWith(inner.querySelector("table"));
    const heading = [...copy.children].find((c) => c.tagName !== "TABLE" && !c.querySelector("table") && c.textContent.trim().length > 0 && !/^(lt|rt|lb|rb)$/.test(c.className));
    if (heading) heading.replaceChildren(title); else copy.prepend(title);
    copy.querySelectorAll(".pagination, .contest-status, form").forEach((x) => x.remove());
    return copy;
  }

  function table(rows, m) {
    const cols = Z.standingsColumns;
    const t = el("table", "standings zenith-mini-standings");
    const head = el("tr");
    head.append(el("th", "top left", "#"), el("th", "top", "Who"), el("th", "top", "="), el("th", "top", "Penalty"));
    const problems = state.standings.problems || [];
    for (const p of problems) {
      const th = el("th", "top");
      const a = el("a", null, p.index);
      a.href = `/contest/${contestId}/problem/${p.index}`;
      a.title = p.name;
      th.append(a);
      head.append(th);
    }
    const extra = cols?.header();
    if (extra) extra.forEach((c, i) => { c.classList.add(cols.cellClass, cols.classes[i]); head.append(c); });
    head.lastChild.classList.add("right");
    t.append(head);
    const me = Z.signedInHandle().toLowerCase();
    rows.forEach((row, i) => {
      const tr = el("tr");
      const striped = i % 2 === 1;
      const who = el("td", "contestant-cell");
      row.party.members.forEach((m, j) => {
        if (j) who.append(", ");
        const rating = state.result?.rows.get(m.handle.toLowerCase())?.before ?? null;
        who.append(Z.handleLink(m.handle, rating));
      });
      if (row.party.teamName) who.prepend(`${row.party.teamName}: `);
      const handle = row.party.members.length === 1 ? row.party.members[0].handle : null;
      const place = row.unofficial ? `${i + 1} (${row.unofficial})` : `${i + 1} (${row.rank})`;
      tr.append(el("td", "left", place), who, el("td", null, String(row.points)), el("td", null, row.penalty ? String(row.penalty) : ""));
      (row.problemResults || []).forEach((r) => tr.append(problemCell(r)));
      const cells = cols?.cells(handle, striped);
      if (cells) cells.forEach((c, k) => { c.classList.add(cols.cellClass, cols.classes[k]); tr.append(c); });
      [...tr.cells].forEach((c) => { if (striped) c.classList.add("dark"); });
      tr.lastChild.classList.add("right");
      if (row.party.members.some((x) => x.handle.toLowerCase() === me)) tr.classList.add("highlighted-row");
      if (row.unofficial) tr.title = row.unofficial === "virtual" ? "Your virtual participation, placed by problems and time" : "Your unofficial participation, placed by problems and time";
      t.append(tr);
    });
    if (!rows.length) {
      const tr = el("tr");
      const td = el("td", "left right", m.empty);
      td.colSpan = head.cells.length;
      tr.append(td);
      t.append(tr);
    }
    const wrap = el("div", "datatable");
    wrap.append(t);
    queueMicrotask(() => cols?.refreshVisibility());
    return wrap;
  }

  // The same marks Codeforces uses: +, +2, -1, with the time of the accepted solution.
  function problemCell(r) {
    const td = el("td");
    const time = r.bestSubmissionTimeSeconds != null ? `${String(Math.floor(r.bestSubmissionTimeSeconds / 3600)).padStart(2, "0")}:${String(Math.floor(r.bestSubmissionTimeSeconds / 60) % 60).padStart(2, "0")}` : "";
    if (r.points > 0) {
      td.append(el("span", "cell-passed-system-test", r.rejectedAttemptCount ? `+${r.rejectedAttemptCount}` : "+"));
      if (time) { td.append(el("br")); td.append(el("span", "cell-time", time)); }
    } else if (r.rejectedAttemptCount) {
      td.append(el("span", "cell-rejected", `-${r.rejectedAttemptCount}`));
    }
    return td;
  }

  window.addEventListener("hashchange", render);
  window.addEventListener("popstate", render);
  (async () => {
    settings = await Z.loadSettings();
    if (!settings.collegeStandings) return;
    if (!onStandingsPage) { addTab(); return; } // elsewhere in the contest, the tab just links here
    Z.onSettingsChange((s) => { settings = s; render(); });
    addTab();
    render();
    Z.onStandings((s) => { state = s; render(); });
  })();
})();
