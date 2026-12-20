// Friends' submissions, on every problem page: which of the handles you track (and you) solved this problem,
// (never you: your own status is in the Your progress box), with a link to each accepted solution and when it was sent. You choose the handles yourself; Codeforces'
// own friends list is only read if you press Import in the friends tracker.
(() => {
  const Z = globalThis.Zenith;
  const m = location.pathname.match(/^\/contest\/(\d+)\/problem\/(\w+)/) || location.pathname.match(/^\/problemset\/problem\/(\d+)\/(\w+)/);
  if (!Z || !Z.cfApi || !Z.solvedMap || !m) return;
  const contestId = Number(m[1]);
  const index = m[2].toUpperCase();
  const el = Z.el;
  let box = null;

  Z.loadSettings().then((s) => { if (s.friendsSubmissions) start(); });
  Z.onSettingsChange((s) => {
    if (!s.friendsSubmissions) { box?.remove(); box = null; } else if (!box) start();
  });

  async function start() {
    const me = Z.signedInHandle();
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar || contestId >= 100000) return;
    box = el("div", "roundbox sidebox zenith-friends-box");
    box.append(el("div", "caption titled", "→ Friends' submissions"));
    Z.collapsible?.(box, "zenith-fold-friends");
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
    form.hidden = true; // the box stays clean until you press +
    const plus = el("button", "zenith-friends-plus", "+");
    plus.type = "button";
    plus.title = "Add a handle to track";
    plus.setAttribute("aria-label", "Add a handle to track");
    plus.addEventListener("click", () => { form.hidden = !form.hidden; plus.classList.toggle("zenith-on", !form.hidden); if (!form.hidden) input.focus(); });
    box.firstChild.append(plus);
    box.append(body, form);
    // Above the timer (Your progress box), under the first Codeforces box.
    const progress = sidebar.querySelector(".zenith-problem-box");
    const first = sidebar.querySelector(".roundbox:not(.zenith-friends-box)");
    if (progress) progress.before(box); else if (first) first.after(box); else sidebar.prepend(box);
    const mine = box;

    // A line under the form says what happened: added, already there, or not found.
    const msg = el("div", "zenith-friends-msg");
    msg.hidden = true;
    box.append(msg);
    let msgTimer = 0;
    const say = (text, kind) => {
      clearTimeout(msgTimer);
      msg.hidden = !text;
      msg.textContent = text || "";
      msg.className = `zenith-friends-msg${kind ? ` zenith-friends-${kind}` : ""}`;
      if (kind === "good") msgTimer = setTimeout(() => { msg.hidden = true; }, 4000);
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const handle = input.value.trim();
      say("");
      if (!handle) return;
      add.disabled = true;
      try {
        const [user] = await Z.cfApi("user.info", { handles: handle });
        const list = await Z.trackedHandles();
        if (user.handle.toLowerCase() === (me || "").toLowerCase()) { input.value = ""; say("That's you. Your own solves are in the Your progress box.", "bad"); return; }
        if (list.some((h) => h.toLowerCase() === user.handle.toLowerCase())) { input.value = ""; say(`${user.handle} is already on your list.`, "bad"); return; }
        list.push(user.handle);
        Z.saveStore(Z.TRACKED_KEY, list);
        input.value = "";
        say(`✓ ${user.handle} added. Checking their submissions…`, "good");
        load();
      } catch {
        say(`No Codeforces user called ${handle}.`, "bad");
      } finally { add.disabled = false; }
    });

    async function load() {
      // Only the handles you track; your own solves are already in the Your progress box.
      const handles = [...new Map((await Z.trackedHandles()).filter((h) => h.toLowerCase() !== (me || "").toLowerCase()).map((h) => [h.toLowerCase(), h])).values()];
      if (box !== mine) return;
      const found = [];
      const failed = [];
      for (const [i, handle] of handles.entries()) {
        if (i && !found.length) body.textContent = `Checking ${i + 1} of ${handles.length}…`;
        try {
          const { solved, tried } = await Z.solvedMap(handle);
          const k = `${contestId}-${index}`;
          const hit = solved[k] || tried[k];
          if (hit) { found.push({ handle, id: hit[0], at: hit[1], cid: hit[2], verdict: hit[3], ok: !!solved[k] }); found.sort((a, b) => (b.ok - a.ok) || (a.at - b.at)); }
        } catch { failed.push(handle); }
        if (box !== mine) return;
        if (found.length) await render(body, found);
      }
      // Say so when a handle couldn't be read, instead of claiming nobody solved it.
      const missed = failed.length ? ` Couldn't read ${failed.length === 1 ? failed[0] : `${failed.length} handles`}; reload to try again.` : "";
      if (!found.length) {
        body.textContent = (handles.length ? "Nobody you track has tried this yet." : "Add handles below to see who solved this.") + missed;
      } else if (missed) body.append(el("div", "zenith-grey small zenith-friends-missed", missed.trim()));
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
      tr.dataset.ok = s.ok ? "1" : "0";
      const who = el("td", "zenith-friends-who");
      who.append(Z.handleLink(s.handle, infos.get(s.handle.toLowerCase())?.rating ?? null));
      const link = el("td");
      const a = el("a", null, "View solution");
      a.href = `/${s.cid >= 100000 ? "gym" : "contest"}/${s.cid}/submission/${s.id}`;
      a.target = "_blank";
      a.textContent = s.ok ? "View solution" : "View attempt";
      link.append(a, el("span", "zenith-friends-ok", s.ok ? " ✅" : ` ${({ WRONG_ANSWER: "❌", TIME_LIMIT_EXCEEDED: "⌛", MEMORY_LIMIT_EXCEEDED: "💡" })[s.verdict] || "⚠️"}`));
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
