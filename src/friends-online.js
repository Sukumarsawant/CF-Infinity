// Friends online: a box in the right column listing which of the friends you track are on Codeforces
// right now. The API's "last online" time only records activity: a user the profile page calls "online
// now" can read hours old there. So the profile page's "Last visit" line is read for up to 40 friends every
// two minutes, three at a time, longest-unchecked first (the results are shared by all open tabs). One user.info call covers names, ratings and photos for up to 300 handles. People seen in the last
// half hour are listed, most recent first; a switch shows everyone.
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.cfApi || !Z.loadStore || document.querySelector(".zenith-online")) return;
  const SETTINGS_KEY = "zenith-settings";
  const TRACKED_KEY = "zenith-tracker-extra";
  const CACHE_KEY = "zenith-friends-online";
  const NOW_S = 5 * 60; // "online now"
  const RECENT_S = 30 * 60; // still listed by default
  const REFRESH_MS = 60_000;
  const PROBE_MS = 2 * 60_000; // a profile read stays valid this long, in any tab
  const PROBE_MAX = 40; // profiles read per round
  const PROBE_PARALLEL = 3;
  const el = Z.el;

  let rows = []; // { handle, rating, photo, seen }
  let at = 0;
  let everyone = false;
  let failed = "";
  let timer = null;
  let box = null;
  let body = null;
  let count = null;
  let busy = false;
  let live = {}; // handle (lower case) -> { seen, at }: what the profile page said

  const rankClass = (r) => (r == null ? "user-black" : r >= 3000 ? "user-legendary" : r >= 2400 ? "user-red" : r >= 2100 ? "user-orange" : r >= 1900 ? "user-violet" : r >= 1600 ? "user-blue" : r >= 1400 ? "user-cyan" : r >= 1200 ? "user-green" : "user-gray");
  const ago = (s) => (s < 60 ? "now" : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`);
  const sinceSeen = (r) => Math.max(0, Math.round(Date.now() / 1000 - r.seen));

  async function enabled() {
    const s = (await Z.loadStore(SETTINGS_KEY)) || {};
    return s.friendsOnline !== false;
  }

  // "online now", "3 minutes ago", "an hour ago", "2 days ago" -> seconds ago (null if it isn't a time).
  function parseAgo(text) {
    const t = text.toLowerCase().replace(/\s+/g, " ").trim();
    if (/online now|just now/.test(t)) return 0;
    const m = t.match(/(\d+|an?|one)\s*(second|minute|hour|day|week|month|year)s?/);
    if (!m) return /yesterday/.test(t) ? 86400 : null;
    const n = /^\d+$/.test(m[1]) ? +m[1] : 1;
    return n * { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000 }[m[2]];
  }

  async function readProfile(handle) {
    const res = await fetch(`/profile/${encodeURIComponent(handle)}`, { credentials: "include" });
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    const item = [...doc.querySelectorAll(".userbox li, .info li, li")].find((li) => /^\s*Last visit/i.test(li.textContent) && li.textContent.length < 100);
    const ago = item ? parseAgo(item.textContent.replace(/^\s*Last visit:?/i, "")) : null;
    return ago == null ? null : Math.floor(Date.now() / 1000) - ago;
  }

  // Profile pages are read for a batch of friends each round (see the order below).
  let probing = false;
  async function probe() {
    if (probing || !rows.length) return;
    probing = true;
    // Who goes first: people last found online, then whoever was read longest ago (never first), so a long
    // list is covered over a few rounds; the API's time only breaks ties. ("Online now" on a profile is
    // live presence: users the API last saw hours ago can show it.)
    const lv = (r) => live[r.handle.toLowerCase()];
    const wasOnline = (r) => !!lv(r) && Math.floor(Date.now() / 1000) - lv(r).seen <= NOW_S;
    const todo = [...rows]
      .filter((r) => !(lv(r) && Date.now() - lv(r).at < PROBE_MS))
      .sort((a, b) => (wasOnline(b) - wasOnline(a)) || ((lv(a)?.at || 0) - (lv(b)?.at || 0)) || (b.seen - a.seen))
      .slice(0, PROBE_MAX);
    let next = 0;
    const worker = async () => {
      while (next < todo.length && box) {
        const r = todo[next++];
        try {
          const seen = await readProfile(r.handle);
          if (seen != null) { live[r.handle.toLowerCase()] = { seen, at: Date.now() }; r.seen = seen; draw(); }
        } catch { /* leave the API's value */ }
        await new Promise((res) => setTimeout(res, 250));
      }
    };
    await Promise.all(Array.from({ length: PROBE_PARALLEL }, worker));
    probing = false;
    Z.saveStore(CACHE_KEY, { at, key: cacheKey, rows, live });
  }

  let cacheKey = "";
  async function fetchRows(force) {
    const handles = (await Z.loadStore(TRACKED_KEY)) || [];
    cacheKey = handles.join(",");
    if (!handles.length) { rows = []; at = Date.now(); return; }
    const saved = await Z.loadStore(CACHE_KEY);
    live = saved && saved.key === cacheKey && saved.live ? saved.live : {};
    if (!force && saved && Date.now() - saved.at < REFRESH_MS && saved.key === cacheKey) { rows = saved.rows; at = saved.at; return; }
    const out = [];
    for (let i = 0; i < handles.length; i += 300) {
      const users = await Z.cfApi("user.info", { handles: handles.slice(i, i + 300).join(";"), checkHistoricHandles: "false" });
      for (const u of users) {
        const l = live[u.handle.toLowerCase()];
        const fresh = l && Date.now() - l.at < 10 * 60_000;
        out.push({ handle: u.handle, rating: u.rating ?? null, photo: u.titlePhoto || u.avatar || "", seen: fresh ? l.seen : u.lastOnlineTimeSeconds || 0 });
      }
    }
    rows = out;
    at = Date.now();
    Z.saveStore(CACHE_KEY, { at, key: cacheKey, rows, live });
  }

  async function refresh(force) {
    if (busy) return;
    busy = true;
    failed = "";
    try { await fetchRows(force); } catch (error) { failed = /not found/i.test(error.message) ? "One of your tracked handles doesn't exist (any more)." : error.message; }
    busy = false;
    draw();
    probe();
  }

  function avatar(r, online) {
    const wrap = el("span", "zenith-online-av");
    if (r.photo) {
      const img = el("img");
      img.src = r.photo.startsWith("//") ? `https:${r.photo}` : r.photo;
      img.alt = "";
      img.loading = "lazy";
      img.width = 26;
      img.height = 26;
      wrap.append(img);
    } else wrap.append(el("span", "zenith-online-ini", r.handle[0].toUpperCase()));
    if (online) wrap.append(el("span", "zenith-online-dot"));
    return wrap;
  }

  function row(r) {
    const s = sinceSeen(r);
    const online = s <= NOW_S;
    const li = el("li", `zenith-online-row${online ? " zenith-online-now" : ""}`);
    const name = el("a", `rated-user ${rankClass(r.rating)}`, r.handle);
    name.href = `/profile/${encodeURIComponent(r.handle)}`;
    li.append(avatar(r, online), name, el("span", "zenith-online-ago", online ? "online" : ago(s)));
    li.title = r.seen ? `Last seen ${new Date(r.seen * 1000).toLocaleString()}` : "Not seen";
    return li;
  }

  function draw() {
    if (!box) return;
    const sorted = [...rows].sort((a, b) => b.seen - a.seen);
    const online = sorted.filter((r) => sinceSeen(r) <= NOW_S);
    const recent = sorted.filter((r) => sinceSeen(r) <= RECENT_S);
    count.textContent = rows.length ? String(online.length) : "";
    count.hidden = !rows.length;
    const shownRows = everyone ? sorted : recent;
    const list = el("ul", "zenith-online-list");
    shownRows.forEach((r) => list.append(row(r)));
    const parts = [];
    if (!rows.length && !failed) {
      parts.push(el("div", "zenith-online-empty", busy ? "Looking…" : "No friends tracked yet. Add some with the + in Friends' submissions on a problem page."));
    } else {
      if (failed) parts.push(el("div", "zenith-online-empty", `Couldn't check: ${failed}`));
      if (!shownRows.length && !failed) parts.push(el("div", "zenith-online-empty", everyone ? "Nobody to show." : "Nobody has been on in the last 30 minutes."));
      if (shownRows.length) { const wrap = el("div", "zenith-online-scroll"); wrap.append(list); parts.push(wrap); }
    }
    const foot = el("div", "zenith-online-foot");
    if (rows.length) {
      const toggle = el("button", "zenith-online-link", everyone ? "Only recent" : `Show all ${rows.length}`);
      toggle.type = "button";
      toggle.addEventListener("click", () => { everyone = !everyone; draw(); });
      foot.append(toggle);
    }
    const secs = Math.round((Date.now() - at) / 1000);
    const stamp = el("span", "zenith-online-stamp", !at ? "" : secs < 60 ? "Updated just now" : `Updated ${ago(secs)} ago`);
    const reload = el("button", "zenith-online-link", busy ? "…" : "↻");
    reload.type = "button";
    reload.title = "Check again";
    reload.addEventListener("click", () => refresh(true));
    foot.append(stamp, reload);
    parts.push(foot);
    body.replaceChildren(...parts);
  }

  function mount() {
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar) return false;
    box = el("div", "roundbox sidebox borderTopRound zenith-online");
    const title = el("div", "caption titled", "→ Friends online ");
    count = el("span", "zenith-online-count");
    count.hidden = true;
    title.append(count);
    body = el("div", "zenith-online-body");
    box.append(title, body);
    const first = [...sidebar.children].find((c) => c.classList?.contains("sidebox") && c !== box);
    if (first) first.after(box); else sidebar.prepend(box);
    Z.collapsible?.(box, "zenith-fold-online");
    return true;
  }

  function unmount() {
    clearInterval(timer);
    timer = null;
    box?.remove();
    box = null;
  }

  // Your own list belongs on your own pages: on someone else's profile it stays out of the way.
  function onSomeoneElsesProfile() {
    const m = location.pathname.match(/^\/profile\/([^/]+)/);
    if (!m) return false;
    const me = Z.signedInHandle?.();
    return !me || decodeURIComponent(m[1]).toLowerCase() !== me.toLowerCase();
  }

  async function start() {
    if (box || onSomeoneElsesProfile() || !(await enabled())) return;
    if (!mount()) return;
    draw();
    refresh(false);
    timer = setInterval(() => { if (!document.hidden) refresh(true); else draw(); }, REFRESH_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - at > REFRESH_MS) refresh(true); });
  }

  start();
  try {
    chrome.storage.onChanged.addListener(async (changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]) { if (await enabled()) start(); else unmount(); }
      if (changes[TRACKED_KEY] && box) refresh(true);
    });
  } catch { /* not running as an extension */ }
})();
