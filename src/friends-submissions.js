// Friends' submissions, on every problem page: which of the handles you track (and you) solved this problem,
// (never you: your own status is in the Your progress box), with a link to each accepted solution and when it was sent. You choose the handles yourself; Codeforces'
// own friends list is only read if you press Import in the friends tracker.
(() => {
  const Z = globalThis.Zenith;
  const m = location.pathname.match(/^\/contest\/(\d+)\/problem\/(\w+)/) || location.pathname.match(/^\/problemset\/problem\/(\d+)\/(\w+)/);
  if (!Z || !Z.cfApi || !m) return;
  const contestId = Number(m[1]);
  const index = m[2].toUpperCase();
  const el = Z.el;
  Z.TRACKED_KEY = "zenith-tracker-extra";
  const SOLVES_KEY = "zenith-tracked-solves";
  const TTL = 10 * 60_000;
  let box = null;

  Z.loadSettings().then((s) => { if (s.friendsSubmissions) start(); });
  Z.onSettingsChange((s) => {
    if (!s.friendsSubmissions) { box?.remove(); box = null; } else if (!box) start();
  });

  Z.trackedHandles = async () => (await Z.loadStore(Z.TRACKED_KEY)) || [];

  // Every problem a handle solved, as "contestId-INDEX" -> its first accepted submission. Kept 10 minutes.
  Z.solvedMap = async (handle) => {
    const all = (await Z.loadStore(SOLVES_KEY)) || {};
    const key = handle.toLowerCase();
    if (all[key] && Date.now() - all[key].at < TTL) return all[key].map;
    const subs = await Z.cfApi("user.status", { handle });
    const map = {};
    for (const s of subs) {
      if (s.verdict !== "OK" || s.problem.contestId == null) continue;
      const k = `${s.problem.contestId}-${s.problem.index}`.toUpperCase();
      if (!map[k] || map[k][1] > s.creationTimeSeconds) map[k] = [s.id, s.creationTimeSeconds, s.contestId ?? s.problem.contestId];
    }
    const fresh = (await Z.loadStore(SOLVES_KEY)) || {};
    fresh[key] = { at: Date.now(), map };
    // Keep the 60 most recently read handles.
    const keys = Object.keys(fresh).sort((a, b) => fresh[b].at - fresh[a].at);
    for (const k of keys.slice(60)) delete fresh[k];
    Z.saveStore(SOLVES_KEY, fresh);
    return map;
  };

  async function start() {
    const me = Z.signedInHandle();
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar || contestId >= 100000) return;
    box = el("div", "roundbox sidebox zenith-friends-box");
    box.append(el("div", "caption titled", "→ Friends' submissions"));
    const body = el("div", "zenith-friends-body zenith-grey small", "Looking for who solved this…");
    const form = el("form", "zenith-friends-add");
    const input = el("input");
    input.placeholder = "Add a handle";
    input.autocomplete = "off";
    const add = el("button", null, "Add");
    add.type = "submit";
    const manage = el("a", "zenith-grey small", "Manage");
    manage.href = "#";
    manage.title = "Open the friends tracker";
    manage.addEventListener("click", (e) => { e.preventDefault(); try { chrome.runtime.sendMessage({ type: "zenith-open-tracker" }); } catch { /* ignore */ } });
    form.append(input, add, manage);
    box.append(body, form);
    // Above the timer (Your progress box), under the first Codeforces box.
    const progress = sidebar.querySelector(".zenith-problem-box");
    const first = sidebar.querySelector(".roundbox:not(.zenith-friends-box)");
    if (progress) progress.before(box); else if (first) first.after(box); else sidebar.prepend(box);
    const mine = box;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const handle = input.value.trim();
      if (!handle) return;
      add.disabled = true;
      try {
        const [user] = await Z.cfApi("user.info", { handles: handle });
        const list = await Z.trackedHandles();
        if (user.handle.toLowerCase() === (me || "").toLowerCase()) { input.value = ""; input.placeholder = "That's you"; return; }
        if (!list.some((h) => h.toLowerCase() === user.handle.toLowerCase())) list.push(user.handle);
        Z.saveStore(Z.TRACKED_KEY, list);
        input.value = "";
        load();
      } catch {
        input.value = "";
        input.placeholder = `No user called ${handle}`;
      } finally { add.disabled = false; }
    });

    async function load() {
      // Only the handles you track; your own solves are already in the Your progress box.
      const handles = [...new Map((await Z.trackedHandles()).filter((h) => h.toLowerCase() !== (me || "").toLowerCase()).map((h) => [h.toLowerCase(), h])).values()];
      if (box !== mine) return;
      const found = [];
      for (const [i, handle] of handles.entries()) {
        if (i && !found.length) body.textContent = `Checking ${i + 1} of ${handles.length}…`;
        try {
          const hit = (await Z.solvedMap(handle))[`${contestId}-${index}`];
          if (hit) { found.push({ handle, id: hit[0], at: hit[1], cid: hit[2] }); found.sort((a, b) => a.at - b.at); }
        } catch { /* a handle that can't be read is left out */ }
        if (box !== mine) return;
        if (found.length) await render(body, found);
      }
      if (!found.length) {
        body.textContent = handles.length ? "Nobody you track has solved this yet." : "Add handles below to see who solved this.";
      }
    }
    load();
  }

  async function render(body, solves) {
    let infos = new Map();
    try { infos = await Z.userInfos(solves.map((s) => s.handle)); } catch { /* colours are a nice-to-have */ }
    const table = el("table", "zenith-friends-table");
    const offset = -new Date().getTimezoneOffset() / 60;
    for (const s of solves) {
      const tr = el("tr");
      const who = el("td", "zenith-friends-who");
      who.append(Z.handleLink(s.handle, infos.get(s.handle.toLowerCase())?.rating ?? null));
      const link = el("td");
      const a = el("a", null, "View solution");
      a.href = `/${s.cid >= 100000 ? "gym" : "contest"}/${s.cid}/submission/${s.id}`;
      a.target = "_blank";
      link.append(a, el("span", "zenith-friends-ok", " ✅"));
      const d = new Date(s.at * 1000);
      const when = el("td", "zenith-friends-when");
      when.append(
        el("div", null, `${d.toLocaleString("en", { month: "short" })}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`),
        el("div", null, d.toLocaleTimeString("en")),
        el("div", "zenith-friends-tz", `UTC${offset >= 0 ? "+" : ""}${offset}`));
      tr.append(who, link, when);
      table.append(tr);
    }
    body.className = "zenith-friends-body";
    body.replaceChildren(table);
  }
})();
