// College and country standings: tabs in the contest menu, next to Standings.
// College standings use Codeforces' own feature for user lists: your organization's members go into a
// private list in your Codeforces account, and the tab opens Codeforces' own standings filtered by that
// list (/contest/<id>/standings?list=<id>). Codeforces draws it, so it opens as fast as normal standings.
// Country standings live at /contest/<id>/standings#country: the full standings filtered by the rated
// users of your country, a list kept for a week, so after the first time they open at once.
(() => {
  const Z = globalThis.Zenith;
  const match = location.pathname.match(/^\/contest\/(\d+)/);
  if (!Z || !Z.loadSettings || !match) return;
  const contestId = match[1];
  const onStandingsPage = /^\/contest\/\d+\/standings\/?$/.test(location.pathname) && !!Z.onStandings;
  const MODES = {
    college: { hash: "#college", tab: "College standings", field: "org", none: "Your Codeforces profile has no organization. Set one in your profile settings to see college standings.", empty: "Nobody from your college is in these standings yet." },
    country: { hash: "#country", tab: "Country standings", field: "country", none: "Your Codeforces profile has no country. Set one in your profile settings to see country standings.", empty: "Nobody from your country is in these standings yet." },
    city: { hash: "#city", tab: "City standings", field: "city", none: "Your Codeforces profile has no city. Set one in your profile settings to see city standings.", empty: "Nobody from your city is in these standings yet." }
  };
  const HASH = MODES.college.hash;
  const mode = () => Object.values(MODES).find((m) => m.hash === location.hash) || null;
  const el = Z.el;

  let state = null;
  let settings = Z.SETTINGS_DEFAULTS;
  let profile = null; // { org, orgId, country } from your own profile page
  let profileError = "";
  const areaSets = {}; // "country" / "city" -> lower-case handles of the rated users there
  const areaErrors = {};
  let myRow = undefined; // your own row when you aren't in the official standings; null if you didn't take part
  const holder = el("div", "zenith-college");
  const status = el("div", "zenith-college-status");

  const nativeTable = () => document.querySelector(".datatable:not(.zenith-college-frame) table.standings:not(.zenith-mini-standings)")?.closest(".datatable");
  const active = () => !!mode() && settings.collegeStandings;
  const me = () => Z.signedInHandle();
  const lc = (h) => h.toLowerCase();

  // ---- The tabs, in Codeforces' own contest menu.
  // The tabs belong to the standings: they show up there (including the friends standings) and nowhere else.
  const inStandings = /^\/contest\/\d+\/standings/.test(location.pathname);
  function addTab() {
    if (!inStandings) return;
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu) return;
    const items = [...menu.children].filter((li) => !li.classList.contains("backLava"));
    const standings = items.find((li) => /\/standings\/?$/.test(li.querySelector("a")?.getAttribute("href") || ""));
    let after = items.find((li) => /\/standings\/friends/.test(li.querySelector("a")?.getAttribute("href") || "")) || standings;
    if (!after) return;
    for (const [key, m] of Object.entries(MODES)) {
      const have = menu.querySelector(`.zenith-${key}-tab`);
      if (have) { after = have; continue; }
      if (key === "city" && !profile?.city) continue; // only for profiles that name a city
      const li = document.createElement("li");
      li.className = `zenith-college-tab zenith-${key}-tab`;
      const a = document.createElement("a");
      a.href = `/contest/${contestId}/standings${m.hash}`;
      a.textContent = m.tab;
      li.append(a);
      after.after(li);
      after = li;
      if (key === "college") {
        collegeLink = a;
        knownList().then((id) => { if (id) a.href = listUrl(id); });
        a.addEventListener("click", (event) => {
          event.preventDefault();
          openCollege();
        });
      } else a.addEventListener("click", (event) => {
        if (onStandingsPage) {
          event.preventDefault();
          location.hash = m.hash;
        }
      });
      // Codeforces' grey highlight slides to the tab under the mouse; it only knows its own tabs,
      // so it's moved onto these by hand.
      li.addEventListener("mouseenter", () => moveLava(li));
    }
    if (!menu.dataset.zenithLava) menu.addEventListener("mouseleave", () => setTimeout(() => { const on = menu.querySelector(".zenith-college-tab.current"); if (on) moveLava(on); }, 600));
    if (standings && !menu.dataset.zenithLava) standings.querySelector("a").addEventListener("click", (event) => {
      if (mode() && /\/standings\/?$/.test(location.pathname)) {
        event.preventDefault();
        history.pushState(null, "", location.pathname + location.search);
        render();
      }
    });
    menu.dataset.zenithLava = "1"; // the two listeners above are added once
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
    const onList = collegeListId && new URLSearchParams(location.search).get("list") === String(collegeListId);
    const on = onList ? menu.querySelector(".zenith-college-tab") : active() ? menu.querySelector(`.zenith-${Object.keys(MODES).find((k) => MODES[k] === mode())}-tab`) : null;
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

  // ---- College standings through a Codeforces list.
  const LIST_NAME = "CF Infinity college";
  // Codeforces pins a small "<list name> ✕" tag at the bottom right while a list filters the standings. It's
  // Codeforces' own tag, and our list is an implementation detail, so it is hidden (only ours, by name).
  let hideTagOn = false; // the "Hide the list tag" setting
  const hideListChip = () => {
    if (!hideTagOn || !/[?&]list=/.test(location.search)) return; // the tag only exists while a list filters the standings
    const hits = [...document.querySelectorAll("body *")].filter((n) => n.children.length <= 4 && n.textContent.length < 60 && n.textContent.includes(LIST_NAME) && !n.closest(".zenith-college-frame, .second-level-menu-list"));
    for (const hit of hits) {
      for (let n = hit; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).position === "fixed") { n.style.setProperty("display", "none", "important"); break; }
      }
    }
  };
  new MutationObserver(() => hideListChip()).observe(document.body, { childList: true });
  for (const ms of [0, 400, 1200, 3000, 6000]) setTimeout(hideListChip, ms);
  const LIST_KEY = "zenith-college-list";
  let collegeLink = null;
  let collegeListId = null;
  let collegeNote = "";
  const listUrl = (id) => `/contest/${contestId}/standings?list=${id}`;
  async function knownList() {
    const saved = await Z.loadStore(LIST_KEY);
    if (saved && saved.owner === me() && saved.listId) collegeListId = saved.listId;
    markTab();
    return collegeListId;
  }
  const csrf = () => document.querySelector('meta[name="X-Csrf-Token"]')?.getAttribute("content") || document.querySelector('input[name="csrf_token"]')?.value || "";
  async function findList() {
    const doc = new DOMParser().parseFromString(await (await fetch("/lists", { credentials: "include" })).text(), "text/html");
    const link = [...doc.querySelectorAll('a[href^="/list/"]')].find((x) => x.textContent.trim() === LIST_NAME);
    return link ? link.getAttribute("href").split("/").pop() : null;
  }
  const post = (url, fields) => fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf_token: csrf(), ...fields }).toString() });

  // Makes (once) and fills (once a week) the private list of your college's members. Codeforces lists
  // hold up to 1000 handles, so the 1000 highest-rated members go in, plus you.
  async function ensureCollegeList() {
    const saved = await Z.loadStore(LIST_KEY);
    profile ||= await loadProfile();
    if (!profile.orgId) return null;
    if (saved && saved.owner === me() && saved.orgId === profile.orgId && saved.listId && Date.now() - saved.at < 7 * 24 * 3600_000) return saved.listId;
    let id = saved?.owner === me() ? saved.listId : null;
    if (id) { const check = await fetch(`/list/${id}`, { credentials: "include" }); if (!check.ok) id = null; }
    id ||= await findList();
    if (!id) {
      await post("/lists/new", { action: "saveList", englishName: LIST_NAME, russianName: "" });
      id = await findList();
    }
    if (!id) throw new Error("Codeforces didn't create the list");
    const handles = (await orgMembers(profile.orgId)).slice(0, 999);
    if (!handles.some((h) => lc(h) === lc(me()))) handles.push(me());
    for (let i = 0; i < handles.length; i += 200) {
      await post(`/list/${id}`, { action: "addMembers", handlesToAdd: handles.slice(i, i + 200).join(" ") });
    }
    Z.saveStore(LIST_KEY, { owner: me(), orgId: profile.orgId, listId: id, at: Date.now(), count: handles.length });
    return id;
  }

  let opening = false;
  async function openCollege() {
    if (opening) return;
    opening = true;
    const quick = me() ? await knownList() : null;
    if (quick) { location.href = listUrl(quick); return; }
    if (!me() || !onStandingsPage) { location.href = `/contest/${contestId}/standings#college`; return; }
    collegeNote = "Setting up your college list on Codeforces. This happens once…";
    if (location.hash !== "#college") location.hash = "#college";
    render();
    try {
      const id = await ensureCollegeList();
      if (!id) { collegeNote = MODES.college.none; render(); return; }
      collegeListId = id;
      if (collegeLink) collegeLink.href = listUrl(id);
      location.href = listUrl(id);
    } catch (error) {
      collegeNote = `Couldn't set up your college list on Codeforces: ${error.message}`;
      render();
    }
  }

  // ---- Data. Your organization and country come from your own profile page (kept for a week).
  // Codeforces' API now gives contest standings only as the whole list, with no filters, so both
  // tabs filter the standings this page already downloads for the rating columns. Your college's
  // members come from its Codeforces ratings page (kept for a day, its pages read side by side), plus
  // anyone the rated list shows at the same organization. Nothing is looked up contestant by contestant.
  let profileP = null;
  const loadProfile = () => (profileP ||= readProfile().catch((e) => { profileP = null; throw e; }));
  async function readProfile() {
    const handle = me();
    const key = "zenith-my-profile-v2"; // v2: older copies may hold the city as the country
    const cached = await Z.loadStore(key);
    if (cached && cached.owner === handle && Date.now() - cached.at < 7 * 24 * 3600_000) return cached;
    const doc = new DOMParser().parseFromString(await (await fetch(`/profile/${encodeURIComponent(handle)}`, { credentials: "include" })).text(), "text/html");
    const orgLink = doc.querySelector('.main-info a[href*="/ratings/organization/"], a[href*="/ratings/organization/"]');
    // The city link comes first and also lives under /ratings/country/, so it is told apart by /city/.
    const countryLink = doc.querySelector('.main-info a[href*="/ratings/country/"]:not([href*="/city/"])');
    const cityLink = doc.querySelector('.main-info a[href*="/city/"]');
    const out = {
      owner: handle, at: Date.now(),
      org: orgLink?.textContent.trim() || "",
      orgId: (orgLink?.getAttribute("href").match(/organization\/(\d+)/) || [])[1] || "",
      country: countryLink?.textContent.trim() || "",
      city: cityLink?.textContent.trim() || ""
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
    const rest = [];
    for (let n = 2; n <= last; n++) rest.push(page(n));
    await Promise.all(rest);
    const list = [...handles];
    Z.saveStore(key, { at: Date.now(), handles: list });
    return list;
  }

  // Rated users of your country (and city, if given), from one rated-list download kept for a week (the
  // list hardly changes from one contest to the next), so these standings open at once after the first time.
  const areaKey = (country, city) => (city ? `zenith-city-${lc(country)}-${lc(city)}` : `zenith-country-${lc(country)}`);
  async function areaHandles(country, city) {
    const key = areaKey(country, city);
    const cached = await Z.loadStore(key);
    if (cached && Date.now() - cached.at < 7 * 24 * 3600_000 && Array.isArray(cached.handles)) return new Set(cached.handles);
    const users = await Z.cfApi("user.ratedList", { activeOnly: "false" });
    const handles = users.filter((u) => lc(u.country || "") === lc(country) && (!city || lc(u.city || "") === lc(city))).map((u) => lc(u.handle));
    Z.saveStore(key, { at: Date.now(), handles });
    return new Set(handles);
  }

  // "Refresh": read your profile and the rated list again, for when either has changed.
  async function refresh() {
    if (profile) for (const city of ["", profile.city]) Z.saveStore(areaKey(profile.country, city), null);
    Z.saveStore("zenith-my-profile-v2", null);
    for (const k of Object.keys(areaSets)) delete areaSets[k];
    for (const k of Object.keys(areaErrors)) delete areaErrors[k];
    areaStarted.clear();
    profile = null; profileP = null; profileError = ""; started = false;
    render();
  }

  let started = false;
  async function loadData() {
    if (started) return;
    started = true;
    try {
      profile = await loadProfile();
    } catch (error) { profileError = error.message; render(); return; }
    render();
  }
  const areaStarted = new Set();
  async function loadArea(key) {
    if (areaStarted.has(key) || !profile?.[key]) return;
    areaStarted.add(key);
    try {
      areaSets[key] = await areaHandles(profile.country, key === "city" ? profile.city : "");
    } catch (error) { areaErrors[key] = error.message; }
    render();
  }

  // You're missing from the official standings when you took part virtually or out of competition.
  // Your own row is then rebuilt from your submissions in this contest, placed by problems and penalty.
  let myRowStarted = false;
  async function loadMyRow() {
    if (myRowStarted || !state?.standings) return;
    myRowStarted = true;
    const mine = lc(me());
    if (state.standings.rows.some((r) => r.party.members.some((x) => lc(x.handle) === mine))) { myRow = null; return; }
    try {
      const subs = (await Z.cfApi("user.status", { handle: me(), from: 1, count: 300 }))
        .filter((x) => String(x.contestId) === String(contestId) && ["VIRTUAL", "OUT_OF_COMPETITION"].includes(x.author?.participantType));
      if (!subs.length) { myRow = null; render(); return; }
      const start = Math.max(...subs.map((x) => x.author.startTimeSeconds || 0));
      const runs = subs.filter((x) => (x.author.startTimeSeconds || 0) === start).sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds);
      const type = runs[0].author.participantType;
      let points = 0;
      let penalty = 0;
      const problemResults = state.standings.problems.map((p) => {
        let rejected = 0;
        let solvedAt = null;
        for (const x of runs) {
          if (x.problem.index !== p.index || solvedAt != null) continue;
          if (x.verdict === "OK") solvedAt = x.relativeTimeSeconds;
          else if (x.verdict && !["COMPILATION_ERROR", "TESTING", "SKIPPED"].includes(x.verdict)) rejected++;
        }
        if (solvedAt != null && solvedAt < 2147483647) {
          points += 1;
          penalty += Math.floor(solvedAt / 60) + 10 * rejected;
          return { points: 1, rejectedAttemptCount: rejected, bestSubmissionTimeSeconds: solvedAt };
        }
        return { points: 0, rejectedAttemptCount: rejected };
      });
      myRow = { party: { members: [{ handle: me() }], participantType: type }, points, penalty, problemResults, unofficial: type === "VIRTUAL" ? "virtual" : "unofficial" };
    } catch { myRow = null; }
    render();
  }

  function rowsFor(m) {
    const mine = lc(me());
    let rows;
    let problems;
    const set = areaSets[m.field];
    if (!state?.standings || !set) return null;
    problems = state.standings.problems;
    rows = state.standings.rows.filter((row) => row.party.members.some((x) => lc(x.handle) === mine || set.has(lc(x.handle))));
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
    loadMyRow();
    if (profileError) return show(note(`Couldn't read your profile: ${profileError}`));
    if (!profile) return show(note("Loading…"));
    const name = profile[m.field];
    if (!name) return show(note(m.none), refreshButton());
    if (m === MODES.college) {
      if (collegeNote) return show(note(collegeNote));
      if (!profile.orgId) return show(note(m.none));
      openCollege();
      return show(note("Opening your college standings…"));
    }
    loadArea(m.field);
    if (areaErrors[m.field]) return show(note(`Couldn't load the rated users of ${name}: ${areaErrors[m.field]}`), refreshButton());
    if (!areaSets[m.field]) return show(note(`Loading the rated users of ${name}. This download happens once a week…`));
    const data = rowsFor(m);
    if (!data) return show(note(`Loading ${m.tab.toLowerCase()}…`));
    show(frame(name, data.rows.length, table(data.rows, data.problems, m)), refreshButton(), status);
  }

  function refreshButton() {
    const b = el("button", "zenith-college-refresh", "⟳ Refresh country and city");
    b.type = "button";
    b.title = "Read your profile and the rated list again";
    b.addEventListener("click", refresh);
    return b;
  }
  const note = (text) => el("div", "zenith-college-note", text);
  const show = (...nodes) => holder.replaceChildren(...nodes);

  // The same box Codeforces draws around its own standings (grey frame, rounded corners, white
  // inside), with the college or country name and the number of contestants as its caption.
  function frame(name, n, inner) {
    const box = el("div", "datatable zenith-college-frame");
    box.style.cssText = "background-color:#E1E1E1;padding-bottom:3px;";
    for (const c of ["lt", "rt", "lb", "rb"]) box.append(el("div", c, "\u00a0"));
    const title = el("div", "zenith-college-caption");
    title.style.cssText = "padding:4px 0 0 6px;font-size:1.4rem;position:relative;";
    title.append(el("b", null, name), ` · ${n} contestant${n === 1 ? "" : "s"}`);
    const body = el("div");
    body.style.cssText = "background-color:white;margin:0.3em 3px 0 3px;position:relative;";
    body.append(el("div", "ilt", "\u00a0"), el("div", "irt", "\u00a0"), inner);
    box.append(title, body);
    return box;
  }

  function table(rows, problems, m) {
    const cols = Z.standingsColumns;
    const t = el("table", "standings zenith-mini-standings");
    const head = el("tr");
    const thWho = el("th", "top", "Who");
    thWho.style.textAlign = "left";
    thWho.style.paddingLeft = "1em";
    const thNo = el("th", "top left", "#");
    thNo.style.width = "4em";
    head.append(thNo, thWho, el("th", "top", "="), el("th", "top", "Penalty"));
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
    if (rows.length) {
      // Accepted / Tried under each problem, like Codeforces' own last row.
      const foot = el("tr");
      const label = el("td", "bottom");
      label.style.cssText = "text-align:left;padding-left:1em;";
      label.append(el("span", "cell-passed-system-test", "Accepted"), el("br"), el("span", "notice", "Tried"));
      foot.append(el("td", "bottom left"), label, el("td", "bottom"), el("td", "bottom"));
      problems.forEach((_, k) => {
        const results = rows.map((r) => r.problemResults?.[k]).filter(Boolean);
        const td = el("td", "bottom smaller");
        td.append(el("span", "cell-passed-system-test", String(results.filter((r) => r.points > 0).length)), el("br"),
          el("span", "notice", String(results.filter((r) => r.points > 0 || r.rejectedAttemptCount > 0).length)));
        foot.append(td);
      });
      while (foot.cells.length < head.cells.length) foot.append(el("td", "bottom"));
      foot.lastChild.classList.add("right");
      t.append(foot);
    }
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
    hideTagOn = settings.hideListTag;
    hideListChip();
    Z.onSettingsChange((next) => { hideTagOn = next.hideListTag; hideListChip(); });
    if (!settings.collegeStandings) return;
    if (!onStandingsPage) { addTab(); return; } // addTab does nothing outside the standings
    Z.onSettingsChange((s) => { settings = s; render(); });
    addTab();
    render();
    if (me()) loadData();
    Z.onStandings((s) => { state = s; render(); });
  })();
})();
