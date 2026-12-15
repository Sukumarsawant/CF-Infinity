// College and country standings: tabs in the contest menu, next to Standings. They show only the
// contestants from your own organization (or country), read from your Codeforces profile, with the
// same Π, Δ and ⮭ columns. You're always in the list: if you took part unofficially (virtual or out
// of competition), your own unofficial row is added in the place your result would have.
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
  let profile = null; // { org, orgId, country } from your own profile page
  let profileError = "";
  let orgData = null; // { rows, problems } for your organization, straight from the API
  let orgError = "";
  let countryMap = null; // handle -> country, from the rated list
  let myRow = undefined; // your own row when you aren't in the official standings; null if you didn't take part
  const holder = el("div", "zenith-college");
  const status = el("div", "zenith-college-status");

  const nativeTable = () => document.querySelector("table.standings:not(.zenith-mini-standings)")?.closest(".datatable");
  const active = () => !!mode() && settings.collegeStandings;
  const me = () => Z.signedInHandle();
  const lc = (h) => h.toLowerCase();

  // ---- The tabs, in Codeforces' own contest menu.
  function addTab() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu || menu.querySelector(".zenith-college-tab")) return;
    const items = [...menu.children].filter((li) => !li.classList.contains("backLava"));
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
      // Codeforces' grey highlight slides to the tab under the mouse; it only knows its own tabs,
      // so it's moved onto these by hand.
      li.addEventListener("mouseenter", () => moveLava(li));
    }
    menu.addEventListener("mouseleave", () => setTimeout(() => { const on = menu.querySelector(".zenith-college-tab.current"); if (on) moveLava(on); }, 600));
    if (standings) standings.querySelector("a").addEventListener("click", (event) => {
      if (mode() && /\/standings\/?$/.test(location.pathname)) {
        event.preventDefault();
        history.pushState(null, "", location.pathname + location.search);
        render();
      }
    });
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
    if (!menu) return;
    const tabs = [...menu.querySelectorAll(".zenith-college-tab")];
    const on = active() ? menu.querySelector(`.zenith-${Object.keys(MODES).find((k) => MODES[k] === mode())}-tab`) : null;
    const current = [...menu.children].find((li) => !tabs.includes(li) && !li.classList.contains("backLava") && li.classList.contains("current"));
    tabs.forEach((t) => { if (t !== on) t.classList.remove("current", "selectedLava"); });
    if (on) {
      if (current) { current.dataset.zenithWasCurrent = "1"; current.classList.remove("current", "selectedLava"); }
      on.classList.add("current", "selectedLava");
      moveLava(on);
    } else {
      const back = menu.querySelector('[data-zenith-was-current="1"]');
      menu.querySelectorAll('[data-zenith-was-current="1"]').forEach((li) => { li.classList.add("current", "selectedLava"); delete li.dataset.zenithWasCurrent; });
      if (back) moveLava(back);
    }
  }

  // ---- Data. Your organization and country come from your own profile page (kept for a week).
  // College standings work like the CF College Standings extension: your organization's members come
  // from its Codeforces ratings page (kept for a day), then one small standings request asks for just
  // those handles. Country standings filter the full standings by the rated list, which the Π and Δ
  // columns load anyway. Neither looks up contestants one by one.
  async function loadProfile() {
    const handle = me();
    const key = "zenith-my-profile";
    const cached = await Z.loadStore(key);
    if (cached && cached.owner === handle && Date.now() - cached.at < 7 * 24 * 3600_000) return cached;
    const doc = new DOMParser().parseFromString(await (await fetch(`/profile/${encodeURIComponent(handle)}`, { credentials: "include" })).text(), "text/html");
    const orgLink = doc.querySelector('.main-info a[href*="/ratings/organization/"], a[href*="/ratings/organization/"]');
    const countryLink = doc.querySelector('.main-info a[href*="/ratings/country/"], a[href*="/ratings/country/"]');
    const out = {
      owner: handle, at: Date.now(),
      org: orgLink?.textContent.trim() || "",
      orgId: (orgLink?.getAttribute("href").match(/organization\/(\d+)/) || [])[1] || "",
      country: countryLink?.textContent.trim() || ""
    };
    Z.saveStore(key, out);
    return out;
  }

  async function orgMembers(orgId) {
    const key = `zenith-org-${orgId}`;
    const cached = await Z.loadStore(key);
    if (cached && Date.now() - cached.at < 24 * 3600_000) return cached.handles;
    const handles = new Set();
    const page = async (n) => {
      const html = await (await fetch(`/ratings/organization/${orgId}${n > 1 ? `/page/${n}` : ""}`, { credentials: "include" })).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll('.ratingsDatatable a[href^="/profile/"], .datatable a[href^="/profile/"]').forEach((a) => handles.add(decodeURIComponent(a.getAttribute("href").split("/profile/")[1])));
      return Math.max(1, ...[...doc.querySelectorAll(".pagination a, .pagination span")].map((x) => +x.textContent.trim()).filter((x) => x > 0));
    };
    const last = Math.min(await page(1), 25);
    for (let n = 2; n <= last; n++) await page(n);
    const list = [...handles];
    Z.saveStore(key, { at: Date.now(), handles: list });
    return list;
  }

  // Standings rows for a list of handles, 400 per request.
  async function standingsFor(handles, unofficial = false) {
    let problems = null;
    const rows = [];
    for (let i = 0; i < handles.length; i += 400) {
      const r = await Z.cfApi("contest.standings", { contestId, handles: handles.slice(i, i + 400).join(";"), showUnofficial: unofficial ? "true" : "false" });
      problems ||= r.problems;
      rows.push(...r.rows);
    }
    rows.sort((a, b) => a.rank - b.rank);
    return { rows, problems: problems || [] };
  }

  let started = false;
  async function loadData() {
    if (started) return;
    started = true;
    try {
      profile = await loadProfile();
    } catch (error) { profileError = error.message; render(); return; }
    render();
    loadMyRow();
    if (profile.orgId) {
      try {
        const handles = await orgMembers(profile.orgId);
        if (!handles.some((h) => lc(h) === lc(me()))) handles.push(me());
        orgData = await standingsFor(handles);
      } catch (error) { orgError = error.message; }
      render();
    }
    try {
      countryMap = (await Z.cfRatedList(contestId)).countries;
    } catch { countryMap = new Map(); }
    render();
  }

  // You're missing from the official standings when you took part virtually or out of competition:
  // your own row is asked for with unofficial results included.
  async function loadMyRow() {
    try {
      const { rows } = await standingsFor([me()], true);
      const official = rows.find((r) => r.party.participantType === "CONTESTANT");
      const other = rows.filter((r) => r.party.participantType !== "CONTESTANT" && r.party.participantType !== "PRACTICE").pop();
      myRow = official || !other ? null : { ...other, unofficial: other.party.participantType === "VIRTUAL" ? "virtual" : "unofficial" };
    } catch { myRow = null; }
    render();
  }

  function rowsFor(m) {
    const mine = lc(me());
    let rows;
    let problems;
    if (m === MODES.college) {
      if (!orgData) return null;
      ({ rows, problems } = orgData);
      rows = rows.slice();
    } else {
      if (!state?.standings || !countryMap) return null;
      const want = lc(profile.country);
      problems = state.standings.problems;
      rows = state.standings.rows.filter((row) => row.party.members.some((x) => lc(x.handle) === mine || lc(countryMap.get(lc(x.handle)) || "") === want));
    }
    if (myRow && !rows.some((r) => r.party.members.some((x) => lc(x.handle) === mine))) {
      // Where you'd be: after everyone who solved more, or as many with less penalty.
      const at = rows.findIndex((r) => r.points < myRow.points || (r.points === myRow.points && (r.penalty || 0) > (myRow.penalty || 0)));
      rows.splice(at < 0 ? rows.length : at, 0, myRow);
    }
    return { rows, problems };
  }

  function render() {
    addTab();
    markTab();
    const native = nativeTable();
    const on = active();
    if (native) native.classList.toggle("zenith-hidden", on);
    if (on && native && !holder.isConnected) native.parentNode.insertBefore(holder, native);
    else if (on && !holder.isConnected) (document.querySelector("#pageContent") || document.body).append(holder);
    holder.hidden = !on;
    if (!on) return;
    const m = mode();
    if (!me()) return show(note(`Sign in to Codeforces to see your ${m.tab.toLowerCase()}.`));
    loadData();
    if (profileError) return show(note(`Couldn't read your profile: ${profileError}`));
    if (!profile) return show(note("Loading…"));
    const name = m === MODES.college ? profile.org : profile.country;
    if (!name) return show(note(m.none));
    if (m === MODES.college && orgError) return show(note(`Couldn't load your college's standings: ${orgError}`));
    const data = rowsFor(m);
    if (!data) return show(note(`Loading ${m.tab.toLowerCase()}…`));
    show(frame(name, data.rows.length, table(data.rows, data.problems, m)), status);
  }

  const note = (text) => el("div", "zenith-college-note", text);
  const show = (...nodes) => holder.replaceChildren(...nodes);

  // A frame like Codeforces' own standings box: a grey bar with the college or country name and the
  // number of contestants, then the table.
  function frame(name, n, inner) {
    const box = el("div", "zenith-college-frame");
    const title = el("div", "zenith-college-caption");
    title.append(el("b", null, name), ` · ${n} contestant${n === 1 ? "" : "s"}`);
    box.append(title, inner);
    return box;
  }

  function table(rows, problems, m) {
    const cols = Z.standingsColumns;
    const t = el("table", "standings zenith-mini-standings");
    const head = el("tr");
    head.append(el("th", "top left", "#"), el("th", "top", "Who"), el("th", "top", "="), el("th", "top", "Penalty"));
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
    const mine = lc(me());
    rows.forEach((row, i) => {
      const tr = el("tr");
      const striped = i % 2 === 1;
      const who = el("td", "contestant-cell");
      row.party.members.forEach((m, j) => {
        if (j) who.append(", ");
        const rating = state?.result?.rows.get(m.handle.toLowerCase())?.before ?? null;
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
      if (row.party.members.some((x) => lc(x.handle) === mine)) tr.classList.add("highlighted-row");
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
    const wrap = el("div", "zenith-college-table");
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
