// Shared Codeforces API access for every Zenith feature: one throttled queue per page,
// and the contestant list that the rating prediction needs.
(() => {
  const Z = (globalThis.Zenith = globalThis.Zenith || {});
  if (Z.cfApi) return;

  // Styles go into the page as an ordinary <style>, not as an extension stylesheet, so dark-mode
  // extensions see them and recolour Zenith together with the rest of Codeforces.
  if (!document.getElementById("zenith-style")) {
    const style = document.createElement("style");
    style.id = "zenith-style";
    (document.head || document.documentElement).append(style);
    try {
      fetch(chrome.runtime.getURL("styles.css")).then((r) => r.text()).then((css) => { style.textContent = css; }).catch(() => {});
    } catch { /* not running as an extension (tests) */ }
  }
  const GAP_MS = 2100; // Codeforces allows about one call every two seconds
  let nextCall = 0;

  Z.cfApi = async function cfApi(method, params = {}) {
    const wait = Math.max(0, nextCall - Date.now());
    nextCall = Math.max(Date.now(), nextCall) + GAP_MS;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const response = await fetch(`https://codeforces.com/api/${method}?${new URLSearchParams(params)}`, { credentials: "omit" });
    let payload = null;
    try { payload = await response.json(); } catch { /* not JSON */ }
    if (!payload) throw new Error(`Codeforces API returned ${response.status}`);
    if (payload.status !== "OK") throw new Error(payload.comment || "Codeforces API request failed");
    return payload.result;
  };

  // Why a contest can't be rated, or null if it can.
  Z.cfUnratedReason = (contest, rows) => {
    if (/unrated|fools/i.test(contest.name)) return "This contest is unrated, so there's no rating change to predict.";
    if (rows.some((row) => row.party.members.length > 1 || row.party.teamId)) return "Team contests are unrated, so there's no rating change to predict.";
    return null;
  };

  // Official contestants with their pre-contest ratings. ratingOf(handle) -> rating or null.
  // Educational rounds only rate contestants below 2100.
  Z.cfContestants = (contest, rows, ratingOf) => {
    let official = rows.filter((row) => row.party.participantType === "CONTESTANT");
    if (/educational/i.test(contest.name)) {
      official = official.filter((row) => { const r = ratingOf(row.party.members[0].handle); return r == null || r < 2100; });
    }
    return official.map((row) => ({
      handle: row.party.members[0].handle,
      points: row.points,
      penalty: row.penalty,
      rating: ratingOf(row.party.members[0].handle)
    }));
  };

  // Rated contestants of a contest; the map also carries each user's organization (map.orgs) and country
  // (map.countries), which the college and country standings use without another call. The list is big,
  // so it's fetched once per page and kept for 12 hours (ratings before a contest don't change while it
  // runs); only the five most recent contests are kept.
  const ratedLists = new Map();
  const RATED_TTL = 12 * 3600_000;
  const toMap = (rows) => {
    const map = new Map(rows.map((r) => [r[0], r[1]]));
    map.orgs = new Map(rows.map((r) => [r[0], r[2] || ""]));
    map.countries = new Map(rows.map((r) => [r[0], r[3] || ""]));
    return map;
  };
  Z.cfRatedList = (contestId) => {
    if (!ratedLists.has(contestId)) {
      const key = `zenith-rated-${contestId}`;
      const pending = (async () => {
        const cached = await Z.loadStore(key);
        if (cached && Date.now() - cached.at < RATED_TTL && Array.isArray(cached.rows)) return toMap(cached.rows);
        const rated = await Z.cfApi("user.ratedList", { activeOnly: "false", contestId });
        const rows = rated.map((u) => [u.handle.toLowerCase(), u.rating, u.organization || "", u.country || ""]);
        Z.saveStore(key, { at: Date.now(), rows });
        const index = ((await Z.loadStore("zenith-rated-index")) || []).filter((id) => String(id) !== String(contestId));
        index.unshift(contestId);
        for (const old of index.splice(5)) { try { chrome.storage.local.remove(`zenith-rated-${old}`); } catch { /* ignore */ } }
        Z.saveStore("zenith-rated-index", index);
        return toMap(rows);
      })();
      pending.catch(() => ratedLists.delete(contestId));
      ratedLists.set(contestId, pending);
    }
    return ratedLists.get(contestId);
  };

  // ---- Shared helpers for the other features ----

  Z.el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // The handle you are signed in as, read from the page header ("" when signed out).
  // Kept separate from "zenith-cf-handle" (which is the live rating graph's manual override).
  let lastSignedInHandle = null;
  Z.signedInHandle = () => {
    const link = document.querySelector('#header a[href^="/profile/"], .lang-chooser a[href^="/profile/"]');
    const handle = link ? decodeURIComponent(link.getAttribute("href").split("/profile/")[1] || "") : "";
    if (handle && handle !== lastSignedInHandle) {
      lastSignedInHandle = handle;
      Z.loadStore("zenith-signed-in-handle").then((prev) => {
        if (prev !== handle) Z.saveStore("zenith-signed-in-handle", handle);
      });
    }
    return handle;
  };

  Z.loadStore = (key) => new Promise((resolve) => {
    try { chrome.storage.local.get([key], (saved) => resolve(saved?.[key])); } catch { resolve(undefined); }
  });
  Z.saveStore = (key, value) => { try { chrome.storage.local.set({ [key]: value }); } catch { /* ignore */ } };

  // Your Codeforces friends, read from the /friends page while you are signed in, kept for 6 hours.
  Z.FRIENDS_KEY = "zenith-friends";
  Z.friendsList = async ({ refresh = false } = {}) => {
    const saved = await Z.loadStore(Z.FRIENDS_KEY);
    const me = Z.signedInHandle();
    if (!refresh && saved && saved.owner === me && Date.now() - saved.at < 6 * 3600_000) return saved.handles;
    if (!me) return saved?.handles || [];
    try {
      const response = await fetch("/friends", { credentials: "include" });
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const handles = [...new Set([...doc.querySelectorAll('.datatable a[href^="/profile/"]')]
        .map((a) => decodeURIComponent(a.getAttribute("href").split("/profile/")[1] || ""))
        .filter((h) => h && h.toLowerCase() !== me.toLowerCase()))];
      Z.saveStore(Z.FRIENDS_KEY, { owner: me, at: Date.now(), handles });
      return handles;
    } catch {
      return saved?.handles || [];
    }
  };

  // Profile info for many handles, 300 per call, cached for two weeks (organizations rarely change).
  Z.ORGS_KEY = "zenith-user-info";
  const INFO_TTL = 14 * 24 * 3600_000;
  Z.userInfos = async (handles, onProgress) => {
    const cache = (await Z.loadStore(Z.ORGS_KEY)) || {};
    const now = Date.now();
    const out = new Map();
    const missing = [];
    for (const h of handles) {
      const c = cache[h.toLowerCase()];
      if (c && now - c.at < INFO_TTL && "country" in c) out.set(h.toLowerCase(), c);
      else missing.push(h);
    }
    for (let i = 0; i < missing.length; i += 300) {
      const batch = missing.slice(i, i + 300);
      let users = [];
      try {
        users = await Z.cfApi("user.info", { handles: batch.join(";"), checkHistoricHandles: "false" });
      } catch (error) {
        // One unknown handle fails the whole call; fall back to smaller batches.
        if (batch.length > 1 && /not found/i.test(error.message)) {
          const bad = (error.message.match(/handles?:? User with handle (\S+) not found/i) || [])[1];
          const rest = batch.filter((h) => h !== bad);
          missing.push(...rest);
          if (bad) cache[bad.toLowerCase()] = { org: "", rating: null, at: now };
          continue;
        }
        throw error;
      }
      for (const u of users) {
        const entry = { org: u.organization || "", country: u.country || "", rating: u.rating ?? null, rank: u.rank || "", at: now };
        cache[u.handle.toLowerCase()] = entry;
        out.set(u.handle.toLowerCase(), entry);
      }
      Z.saveStore(Z.ORGS_KEY, cache);
      onProgress?.(Math.min(i + 300, missing.length), missing.length);
    }
    return out;
  };

  // A small − / + in a sidebar box's title that folds the box up to just the title; the choice is kept.
  Z.collapsible = (box, key, tries = 10) => {
    const caption = box?.querySelector(".caption");
    if (!caption) { if (tries > 0) setTimeout(() => Z.collapsible(box, key, tries - 1), 100); return; }
    if (caption.querySelector(".zenith-box-collapse")) return;
    const button = Z.el("button", "zenith-box-collapse", "−");
    button.type = "button";
    const set = (folded) => {
      box.classList.toggle("zenith-box-folded", folded);
      button.textContent = folded ? "+" : "−";
      button.title = folded ? "Expand" : "Collapse";
    };
    caption.append(button);
    Z.loadStore(key).then((folded) => set(!!folded));
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const next = !box.classList.contains("zenith-box-folded");
      set(next);
      Z.saveStore(key, next);
    });
  };

  // A rating-coloured profile link, using Codeforces' own classes.
  Z.handleLink = (handle, rating) => {
    const a = Z.el("a", `rated-user ${rating == null ? "user-black" : Z.rankOf(rating).cls}`, handle);
    a.href = `/profile/${encodeURIComponent(handle)}`;
    return a;
  };
})();

