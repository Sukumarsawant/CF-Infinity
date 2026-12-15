// CF Infinity friends tracker: the handles you choose to track, with ratings, last rating change and recent
// solves. The same list feeds Friends' submissions on problem pages. Codeforces' own friends list is only
// read when you press Import.
const EXTRA_KEY = "zenith-tracker-extra";
const CACHE_KEY = "zenith-tracker-cache";
const CACHE_MS = 15 * 60_000;
const WEEK_S = 7 * 24 * 3600;
const BANDS = [
  [3000, "#ff0000", true], [2400, "#ff0000"], [2100, "#ff8c00"], [1900, "#aa00aa"],
  [1600, "#0000ff"], [1400, "#03a89e"], [1200, "#008000"], [-Infinity, "#808080"]
];
const colorOf = (r) => (r == null ? "inherit" : BANDS.find(([from]) => r >= from)[1]);

const $ = (id) => document.getElementById(id);
const get = (key) => new Promise((res) => chrome.storage.local.get([key], (s) => res(s[key])));
const set = (key, value) => chrome.storage.local.set({ [key]: value });

let nextCall = 0;
async function api(method, params) {
  const wait = Math.max(0, nextCall - Date.now());
  nextCall = Math.max(Date.now(), nextCall) + 2100;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetch(`https://codeforces.com/api/${method}?${new URLSearchParams(params)}`, { credentials: "omit" });
  const body = await res.json().catch(() => null);
  if (!body) throw new Error(`Codeforces API returned ${res.status}`);
  if (body.status !== "OK") throw new Error(body.comment || "Codeforces API request failed");
  return body.result;
}

const ago = (sec) => {
  const d = Date.now() / 1000 - sec;
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))}m ago`;
  if (d < 86400) return `${Math.round(d / 3600)}h ago`;
  return `${Math.round(d / 86400)}d ago`;
};
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href, cls) => { const a = el("a", text, cls); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const problemUrl = (p) => (p.contestId >= 100000 ? `https://codeforces.com/gym/${p.contestId}/problem/${p.index}` : `https://codeforces.com/contest/${p.contestId}/problem/${p.index}`);

async function handles() {
  const extra = (await get(EXTRA_KEY)) || [];
  const seen = new Map();
  for (const h of extra) if (!seen.has(h.toLowerCase())) seen.set(h.toLowerCase(), { handle: h, from: "added" });
  return { list: [...seen.values()] };
}

// Reads the handles on your Codeforces friends page (you must be signed in on codeforces.com).
async function officialFriends() {
  const response = await fetch("https://codeforces.com/friends", { credentials: "include" });
  const doc = new DOMParser().parseFromString(await response.text(), "text/html");
  const me = doc.querySelector('#header a[href^="/profile/"], .lang-chooser a[href^="/profile/"]')?.getAttribute("href").split("/profile/")[1];
  if (!me) throw new Error("Sign in to Codeforces in this browser first.");
  return [...new Set([...doc.querySelectorAll('.datatable a[href^="/profile/"]')]
    .map((a) => decodeURIComponent(a.getAttribute("href").split("/profile/")[1] || ""))
    .filter((h) => h && h.toLowerCase() !== me.toLowerCase()))];
}

// A new load (Refresh, Add, Reset...) cancels the one still running: reading a long list takes minutes,
// and without this the old run kept redrawing the list and saving its cache after you had reset it.
let loadId = 0;
// "online now", "3 minutes ago", "an hour ago"... -> seconds ago (null if it isn't a time).
function parseAgo(text) {
  const t = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (/online now|just now/.test(t)) return 0;
  const m = t.match(/(\d+|an?|one)\s*(second|minute|hour|day|week|month|year)s?/);
  if (!m) return /yesterday/.test(t) ? 86400 : null;
  const n = /^\d+$/.test(m[1]) ? +m[1] : 1;
  return n * { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000 }[m[2]];
}
async function profileSeen(handle) {
  try {
    const res = await fetch(`https://codeforces.com/profile/${encodeURIComponent(handle)}`, { credentials: "include" });
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    const item = [...doc.querySelectorAll("li")].find((li) => /^\s*Last visit/i.test(li.textContent) && li.textContent.length < 100);
    const ago = item ? parseAgo(item.textContent.replace(/^\s*Last visit:?/i, "")) : null;
    return ago == null ? null : Math.floor(Date.now() / 1000) - ago;
  } catch { return null; }
}

async function load(force) {
  const mine = ++loadId;
  const stale = () => mine !== loadId;
  const { list } = await handles();
  if (stale()) return;
  $("who").textContent = list.length ? `${list.length} handle${list.length === 1 ? "" : "s"} you track` : "Handles you track";
  if (!list.length) {
    $("status").textContent = "Add a handle above, or import your Codeforces friends.";
    render([], []);
    return;
  }
  const cache = (force ? {} : (await get(CACHE_KEY))) || {};
  if (stale()) return;
  const now = Date.now();
  const people = [];
  const status = $("status");
  try {
    status.textContent = "Reading profiles…";
    const infos = await api("user.info", { handles: list.map((x) => x.handle).join(";") });
    if (stale()) return;
    const byHandle = new Map(infos.map((u) => [u.handle.toLowerCase(), u]));
    // Names, ratings and last online come with the profiles, so the table shows at once; the contest and
    // solve columns are filled in one handle at a time afterwards.
    const entries = list.map((x) => ({ x, info: byHandle.get(x.handle.toLowerCase()) })).filter((e) => e.info);
    for (const e of entries) {
      const c = cache[e.info.handle.toLowerCase()];
      people.push(c && now - c.at <= CACHE_MS ? { ...e.x, info: e.info, ...c } : { ...e.x, info: e.info, last: null, solves: [], pending: true });
    }
    render(people);
    for (const [i, { x, info }] of entries.entries()) {
      let c = cache[info.handle.toLowerCase()];
      if (!c || now - c.at > CACHE_MS) {
        status.textContent = `Reading activity: ${i + 1} / ${list.length}`;
        const [rating, subs] = await Promise.all([
          api("user.rating", { handle: info.handle }).catch(() => []),
          api("user.status", { handle: info.handle, from: 1, count: 100 }).catch(() => [])
        ]);
        if (stale()) return;
        // "Last visit" from the profile page: the API's last-online time can differ by hours.
        const lastVisit = await profileSeen(info.handle);
        const last = rating[rating.length - 1] || null;
        const weekAgo = Date.now() / 1000 - WEEK_S;
        const solves = [];
        const seen = new Set();
        for (const s of subs) {
          if (s.verdict !== "OK" || s.creationTimeSeconds < weekAgo) continue;
          const k = `${s.problem.contestId}${s.problem.index}`;
          if (seen.has(k)) continue;
          seen.add(k);
          solves.push({ t: s.creationTimeSeconds, p: { contestId: s.problem.contestId, index: s.problem.index, name: s.problem.name, rating: s.problem.rating } });
        }
        c = { at: now, seen: lastVisit, last: last && { delta: last.newRating - last.oldRating, name: last.contestName, t: last.ratingUpdateTimeSeconds, contestId: last.contestId }, solves };
        cache[info.handle.toLowerCase()] = c;
        set(CACHE_KEY, cache);
      }
      people[i] = { ...x, info, ...c };
      render(people);
    }
    status.textContent = "";
  } catch (error) {
    if (!stale()) status.textContent = `Couldn't read Codeforces: ${error.message}`;
  }
  if (!stale()) render(people);
}


function render(people) {
  const body = $("friends").tBodies[0];
  body.replaceChildren();
  [...people].sort((a, b) => (b.info.rating ?? -1) - (a.info.rating ?? -1)).forEach((p) => {
    const tr = el("tr");
    const h = link(p.info.handle, `https://codeforces.com/profile/${p.info.handle}`, "handle");
    h.style.color = colorOf(p.info.rating);
    const who = el("td");
    who.append(h);
    const rating = el("td", p.info.rating != null ? String(p.info.rating) : "unrated");
    rating.style.color = colorOf(p.info.rating);
    const last = el("td");
    if (p.last) {
      last.append(el("span", p.last.delta >= 0 ? `+${p.last.delta}` : String(p.last.delta), p.last.delta >= 0 ? "up" : "down"), " ");
      last.append(link(p.last.name.length > 34 ? `${p.last.name.slice(0, 33)}…` : p.last.name, `https://codeforces.com/contest/${p.last.contestId}`), el("span", ` · ${ago(p.last.t)}`, "muted"));
    } else last.append(el("span", p.pending ? "…" : "no contests yet", "muted"));
    const solves = el("td", null, "solves");
    if (p.pending) solves.append(el("span", "…", "muted"));
    else solves.append(el("b", String(p.solves.length)), " ");
    p.solves.slice(0, 3).forEach((s) => solves.append(link(`${s.p.contestId}${s.p.index}`, problemUrl(s.p))));
    const seenAt = p.seen ?? p.info.lastOnlineTimeSeconds;
    const online = el("td", p.pending ? "…" : seenAt ? (Date.now() / 1000 - seenAt < 300 ? "online now" : ago(seenAt)) : "", "muted");
    const actions = el("td");
    {
      const x = el("button", "×", "remove");
      x.title = "Stop tracking";
      x.addEventListener("click", async () => {
        const extra = ((await get(EXTRA_KEY)) || []).filter((h) => h.toLowerCase() !== p.info.handle.toLowerCase());
        await set(EXTRA_KEY, extra);
        load(false);
      });
      actions.append(x);
    }
    tr.append(who, rating, last, solves, online, actions);
    body.append(tr);
  });
}

$("refresh").addEventListener("click", () => load(true));
$("reset").addEventListener("click", async () => {
  const have = (await get(EXTRA_KEY)) || [];
  if (!have.length) { $("status").textContent = "The list is already empty."; return; }
  const ok = confirm(`Reset your friends list?\n\nThis deletes all ${have.length} handle${have.length === 1 ? "" : "s"} you track here. Friends' submissions on problem pages and the badges on the problemset use this same list, so they will be empty too.\n\nThis can't be undone.`);
  if (!ok) return;
  await set(EXTRA_KEY, []);
  await new Promise((res) => chrome.storage.local.remove([CACHE_KEY, "zenith-tracked-solves"], res));
  $("status").textContent = "Friends list reset.";
  load(false);
});
$("import").addEventListener("click", async () => {
  const ok = confirm("Import your Codeforces friends?\n\nIf you follow many people this list gets messy, and every problem page will take longer to check who solved it (about 2 seconds per handle the first time). You can remove handles one by one afterwards.");
  if (!ok) return;
  $("status").textContent = "Reading your Codeforces friends…";
  try {
    const friends = await officialFriends();
    const extra = (await get(EXTRA_KEY)) || [];
    const have = new Set(extra.map((h) => h.toLowerCase()));
    const added = friends.filter((h) => !have.has(h.toLowerCase()));
    await set(EXTRA_KEY, [...extra, ...added]);
    $("status").textContent = `Imported ${added.length} friend${added.length === 1 ? "" : "s"}.`;
    load(false);
  } catch (error) {
    $("status").textContent = `Couldn't read your friends: ${error.message}`;
  }
});
$("add").addEventListener("submit", async (e) => {
  e.preventDefault();
  const handle = $("add-handle").value.trim();
  if (!handle) return;
  $("status").textContent = "";
  try {
    const [user] = await api("user.info", { handles: handle });
    const extra = (await get(EXTRA_KEY)) || [];
    if (!extra.some((h) => h.toLowerCase() === user.handle.toLowerCase())) extra.push(user.handle);
    await set(EXTRA_KEY, extra);
    $("add-handle").value = "";
    await load(false);
    $("status").textContent = `✓ ${user.handle} added.`;
  } catch {
    $("status").textContent = `No Codeforces user called ${handle}.`;
  }
});
load(false);
