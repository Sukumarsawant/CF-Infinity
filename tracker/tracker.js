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

async function load(force) {
  const { list } = await handles();
  $("who").textContent = list.length ? `${list.length} handle${list.length === 1 ? "" : "s"} you track` : "Handles you track";
  if (!list.length) {
    $("status").textContent = "Add a handle above, or import your Codeforces friends.";
    render([], []);
    return;
  }
  const cache = (force ? {} : (await get(CACHE_KEY))) || {};
  const now = Date.now();
  const people = [];
  const status = $("status");
  try {
    status.textContent = "Reading profiles…";
    const infos = await api("user.info", { handles: list.map((x) => x.handle).join(";") });
    const byHandle = new Map(infos.map((u) => [u.handle.toLowerCase(), u]));
    for (const [i, x] of list.entries()) {
      const info = byHandle.get(x.handle.toLowerCase());
      if (!info) continue;
      let c = cache[info.handle.toLowerCase()];
      if (!c || now - c.at > CACHE_MS) {
        status.textContent = `Reading activity: ${i + 1} / ${list.length}`;
        const [rating, subs] = await Promise.all([
          api("user.rating", { handle: info.handle }).catch(() => []),
          api("user.status", { handle: info.handle, from: 1, count: 100 }).catch(() => [])
        ]);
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
        c = { at: now, last: last && { delta: last.newRating - last.oldRating, name: last.contestName, t: last.ratingUpdateTimeSeconds, contestId: last.contestId }, solves };
        cache[info.handle.toLowerCase()] = c;
        set(CACHE_KEY, cache);
      }
      people.push({ ...x, info, ...c });
      render(people, feed(people));
    }
    status.textContent = "";
  } catch (error) {
    status.textContent = `Couldn't read Codeforces: ${error.message}`;
  }
  render(people, feed(people));
}

const feed = (people) => people.flatMap((p) => p.solves.map((s) => ({ ...s, who: p.info }))).sort((a, b) => b.t - a.t).slice(0, 40);

function render(people, items) {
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
    } else last.append(el("span", "no contests yet", "muted"));
    const solves = el("td", null, "solves");
    solves.append(el("b", String(p.solves.length)), " ");
    p.solves.slice(0, 3).forEach((s) => solves.append(link(`${s.p.contestId}${s.p.index}`, problemUrl(s.p))));
    const online = el("td", p.info.lastOnlineTimeSeconds ? ago(p.info.lastOnlineTimeSeconds) : "", "muted");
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
  const list = $("feed");
  list.replaceChildren();
  if (!items.length) list.append(el("li", "No solves in the last 7 days.", "muted"));
  for (const s of items) {
    const li = el("li");
    const who = link(s.who.handle, `https://codeforces.com/profile/${s.who.handle}`, "handle");
    who.style.color = colorOf(s.who.rating);
    li.append(who, " solved ", link(`${s.p.contestId}${s.p.index} ${s.p.name}`, problemUrl(s.p)));
    if (s.p.rating) li.append(el("span", ` (${s.p.rating})`, "muted"));
    li.append(el("span", ` · ${ago(s.t)}`, "muted"));
    list.append(li);
  }
}

$("refresh").addEventListener("click", () => load(true));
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
  try {
    const [user] = await api("user.info", { handles: handle });
    const extra = (await get(EXTRA_KEY)) || [];
    if (!extra.some((h) => h.toLowerCase() === user.handle.toLowerCase())) extra.push(user.handle);
    await set(EXTRA_KEY, extra);
    $("add-handle").value = "";
    load(false);
  } catch {
    $("status").textContent = `No Codeforces user called ${handle}.`;
  }
});
load(false);
