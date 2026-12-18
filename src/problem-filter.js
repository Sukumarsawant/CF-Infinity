// Problemset picker: a box in Codeforces' own sidebar style, under its "Filter Problems" box. Pick a
// division from a dropdown, then the problem letters (A, B, C…), e.g. only Div 2 B, and how to sort
// (newest, oldest, by rating or by how many solved it). The matching problems replace the rows of
// Codeforces' own problemset table and keep Codeforces' own tag and rating filters.
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.cfApi || document.querySelector(".zenith-pfilter")) return;
  const { el } = Z;
  const STORE = "zenith-problem-filter";
  const SH_STORE = "zenith-sharingan";
  const CONTESTS = "zenith-contest-divs";
  const DAY = 24 * 3600_000;
  const DIVS = [["1", "Div 1"], ["2", "Div 2"], ["3", "Div 3"], ["4", "Div 4"], ["1+2", "Div 1 + 2"], ["edu", "Educational"], ["other", "Other"]];
  const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I+"];
  const PAGE = 100;

  let settings = Z.SETTINGS_DEFAULTS;
  let pick = { div: "", letters: [], sort: "new", hideSolved: false };
  let headCol = ""; // the column of that sort, to flip its direction on the next press
  let headSort = ""; // a sort chosen with Codeforces' own column buttons while the table is rewritten
  let box = null;
  let note = null;
  let shown = PAGE;
  let saved = null; // Codeforces' own rows, to put back

  const table = () => document.querySelector("table.problems");
  // Cells another Zenith feature added (the Friends column) are not part of Codeforces' own row.
  const nativeCells = (tr) => [...tr.cells].filter((c) => !c.classList.contains("zenith-fcell"));
  const body = () => table()?.tBodies[0] || table();

  Z.divisionOf = (name) => {
    if (/Div\.?\s*1\s*\+\s*Div\.?\s*2|Div\.?\s*1\+2/i.test(name)) return "1+2";
    if (/Educational/i.test(name)) return "edu";
    const m = name.match(/Div\.?\s*([1-4])/i);
    return m ? m[1] : "other";
  };
  const letterOf = (index) => {
    const c = index[0].toUpperCase();
    return c >= "A" && c <= "H" ? c : "I+";
  };

  async function contestDivs() {
    const cached = await Z.loadStore(CONTESTS);
    if (cached && Date.now() - cached.at < DAY) return cached.map;
    const list = await Z.cfApi("contest.list", { gym: false });
    const map = {};
    for (const c of list) map[c.id] = Z.divisionOf(c.name);
    Z.saveStore(CONTESTS, { at: Date.now(), map });
    return map;
  }

  // Codeforces' own filters from the address: tags=dp,1200-1600 and the like.
  function cfFilters() {
    const raw = new URLSearchParams(location.search).get("tags") || "";
    const parts = raw.split(",").map((t) => t.trim()).filter(Boolean);
    let min = 0; let max = Infinity;
    const tags = [];
    for (const t of parts) {
      // One side may be left empty: "1200-" or "-1500".
      const r = t.match(/^(\d*)-(\d*)$/);
      if (r) { min = +r[1] || 0; max = +r[2] || Infinity; } else tags.push(t.toLowerCase());
    }
    const any = tags.includes("combine-tags-by-or");
    return { tags: tags.filter((t) => t !== "combine-tags-by-or"), any, min, max };
  }

  let solvedCache = null;
  async function myStatus() {
    if (solvedCache) return solvedCache;
    const me = Z.signedInHandle();
    const solved = new Set(); const tried = new Set();
    if (me) {
      try {
        const subs = await Z.cfApi("user.status", { handle: me });
        for (const s of subs) {
          const k = `${s.problem.contestId}${s.problem.index}`;
          if (s.verdict === "OK") solved.add(k); else tried.add(k);
        }
      } catch { /* show without marks */ }
    }
    solvedCache = { solved, tried };
    return solvedCache;
  }

  const SORTS = [["new", "Newest first"], ["old", "Oldest first"], ["easy", "Rating: low to high"], ["hard", "Rating: high to low"], ["most", "Most solved"], ["least", "Least solved"]];
  const pickActive = () => settings.problemFilter && !!(pick.div || pick.letters.length || pick.sort !== "new");
  // Sharingan: the table shows only what one chosen user solved (optionally minus what you solved).
  let sh = { handle: "", mine: false, on: false };
  let shBox = null;
  let shNote = null;
  const shOn = () => !!(settings.sharingan && sh.handle && sh.on);
  const active = () => pickActive() || shOn();
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const change = (next) => { pick = next; headSort = ""; headCol = ""; shown = PAGE; Z.saveStore(STORE, pick); drawBox(); run(); };

  function select(options, value, onChange, label) {
    const s = el("select", "zenith-pselect");
    s.setAttribute("aria-label", label);
    for (const [v, text] of options) {
      const o = el("option", null, text);
      o.value = v;
      if (v === value) o.selected = true;
      s.append(o);
    }
    s.addEventListener("change", () => onChange(s.value));
    return s;
  }

  // A box in Codeforces' own sidebar style, right under its "Filter Problems" box.
  function placeBox() {
    box = el("div", "roundbox sidebox borderTopRound zenith-pfilter");
    const caption = el("div", "caption titled", "→ Pick problems");
    const inner = el("div", "zenith-pbody");
    box.append(caption, inner);
    Z.collapsible?.(box, "zenith-fold-pick");
    const captions = [...document.querySelectorAll("#sidebar .caption")];
    const cfFilter = captions.find((c) => /filter problems/i.test(c.textContent))?.closest(".roundbox");
    if (cfFilter) cfFilter.after(box);
    else if (document.querySelector("#sidebar")) document.querySelector("#sidebar").prepend(box);
    else table()?.closest(".datatable")?.before(box);
  }

  // Like Codeforces' own Filter Problems box, choices take effect when you press Apply.
  let draft = null;
  let prefill = null; // what you used last time: shown in the boxes, but nothing is applied until you press Apply
  function drawBox() {
    if (!box) placeBox();
    const from = prefill || pick;
    prefill = null;
    draft = { ...from, letters: [...from.letters] };
    const inner = box.querySelector(".zenith-pbody");
    const row = (label, ...content) => {
      const r = el("div", "zenith-prow");
      r.append(el("span", "zenith-plabel", label), ...content);
      return r;
    };
    const divSelect = select([["", "Any"], ...DIVS], draft.div, (v) => { draft.div = v; }, "Division");
    const letters = el("div", "zenith-pletters");
    for (const v of LETTERS) {
      const b = el("button", "zenith-pchip", v);
      b.type = "button";
      b.title = `Problem ${v}`;
      const paint = () => {
        const on = draft.letters.includes(v);
        b.classList.toggle("zenith-pchip-on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      };
      paint();
      b.addEventListener("click", () => { draft.letters = toggle(draft.letters, v); paint(); });
      letters.append(b);
    }
    const sortSelect = select(SORTS, draft.sort, (v) => { draft.sort = v; }, "Sort by");
    const foot = el("div", "zenith-pfoot");
    const apply = el("input", "zenith-papply");
    apply.type = "submit";
    apply.value = "Apply";
    apply.addEventListener("click", (e) => { e.preventDefault(); change({ ...draft, letters: [...draft.letters] }); });
    foot.append(apply);
    if (pickActive()) {
      const clear = el("a", "zenith-pclear", "Clear");
      clear.href = "#";
      clear.addEventListener("click", (e) => { e.preventDefault(); change({ div: "", letters: [], sort: "new", hideSolved: false }); });
      foot.append(clear);
    }
    note = el("div", "zenith-pnote");
    inner.replaceChildren(row("Division:", divSelect), row("Problem:", letters), row("Sort:", sortSelect), foot, note);
    box.hidden = !settings.problemFilter;
  }

  function restore() {
    const b = body();
    if (saved && b) { b.replaceChildren(...saved); saved = null; }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.remove("zenith-hidden"));
    if (note) note.textContent = "";
    document.querySelector(".zenith-pmore-row")?.remove();
  }

  // The full problem list is fetched once per page and reused for every change of filter.
  let problemsCache = null;
  const allProblems = () => (problemsCache ||= Z.cfApi("problemset.problems", {}).catch((e) => { problemsCache = null; throw e; }));

  let runId = 0;
  async function run() {
    const id = ++runId;
    if (!active()) { if (shNote) shNote.textContent = ""; return restore(); }
    note.textContent = "Loading problems…";
    if (shNote && shOn()) shNote.textContent = `Reading ${sh.handle}'s submissions… (a few seconds)`;
    let problems, stats, divs = {}, me, theirs = null;
    try {
      // Their solves are asked for first (calls go out one at a time), and the division list is only
      // fetched if you actually picked a division.
      const first = shOn() ? Z.solvedMap(sh.handle) : null;
      const [t, res, m, d] = await Promise.all([first, allProblems(), myStatus(), settings.problemFilter && pick.div ? contestDivs() : {}]);
      problems = res.problems; stats = res.problemStatistics; divs = d; me = m; theirs = t?.solved || null;
    } catch (error) {
      if (id === runId) { note.textContent = `Couldn't load problems: ${error.message}`; if (shNote) shNote.textContent = `Couldn't read ${sh.handle}'s submissions: ${error.message}`; }
      return;
    }
    if (id !== runId) return;
    const solvedBy = new Map(stats.map((s) => [`${s.contestId}${s.index}`, s.solvedCount]));
    const f = cfFilters();
    const list = problems.filter((p) => {
      const key = `${p.contestId}${p.index}`;
      if (theirs && !theirs[`${p.contestId}-${p.index.toUpperCase()}`]) return false;
      if (shOn() && sh.mine && me.solved.has(key)) return false;
      if (settings.problemFilter && pick.div && (divs[p.contestId] || "other") !== pick.div) return false;
      if (settings.problemFilter && pick.letters.length && !pick.letters.includes(letterOf(p.index))) return false;
      if ((pick.hideSolved || cfHidesSolved()) && me.solved.has(key)) return false;
      if (f.tags.length && !f.tags[f.any ? "some" : "every"]((t) => p.tags.includes(t))) return false;
      if ((f.min || f.max !== Infinity) && !(p.rating >= f.min && p.rating <= f.max)) return false;
      return true;
    });
    const order = { old: (a, b) => a.contestId - b.contestId || a.index.localeCompare(b.index),
      easy: (a, b) => (a.rating || 9999) - (b.rating || 9999), hard: (a, b) => (b.rating || 0) - (a.rating || 0),
      most: (a, b) => (solvedBy.get(`${b.contestId}${b.index}`) || 0) - (solvedBy.get(`${a.contestId}${a.index}`) || 0),
      least: (a, b) => (solvedBy.get(`${a.contestId}${a.index}`) || 0) - (solvedBy.get(`${b.contestId}${b.index}`) || 0) }[pick.sort];
    const names = { name: (a, b) => a.name.localeCompare(b.name) };
    const byHead = { "id-asc": (a, b) => a.contestId - b.contestId || a.index.localeCompare(b.index),
      "id-desc": (a, b) => b.contestId - a.contestId || b.index.localeCompare(a.index),
      "rating-asc": (a, b) => (a.rating || 9999) - (b.rating || 9999), "rating-desc": (a, b) => (b.rating || 0) - (a.rating || 0),
      "solved-asc": (a, b) => (solvedBy.get(`${a.contestId}${a.index}`) || 0) - (solvedBy.get(`${b.contestId}${b.index}`) || 0),
      "solved-desc": (a, b) => (solvedBy.get(`${b.contestId}${b.index}`) || 0) - (solvedBy.get(`${a.contestId}${a.index}`) || 0),
      "name-asc": names.name, "name-desc": (a, b) => b.name.localeCompare(a.name) }[headSort];
    if (byHead) list.sort(byHead);
    else if (order && settings.problemFilter) list.sort(order);
    draw(list, solvedBy, me);
  }

  // Codeforces' own checkboxes in the sidebar "Settings" box, read by the words next to them.
  function cfCheckbox(words) {
    const label = [...document.querySelectorAll("#sidebar label, #sidebar div")].find((x) => words.test(x.textContent) && x.textContent.length < 80 && x.querySelector?.("input[type=checkbox]"));
    return label?.querySelector("input[type=checkbox]") || null;
  }
  const cfShowsTags = () => cfCheckbox(/show tags for unsolved/i)?.checked ?? true;
  const cfHidesSolved = () => cfCheckbox(/hide solved/i)?.checked ?? false;
  // Codeforces changes these in its own way (and may reload the page); the rewritten table follows them too.
  function watchCfSettings() {
    for (const words of [/show tags for unsolved/i, /hide solved/i]) {
      const box = cfCheckbox(words);
      if (box && !box.dataset.zenithWatched) {
        box.dataset.zenithWatched = "1";
        box.addEventListener("change", () => { if (active()) setTimeout(run, 60); });
      }
    }
  }

  function fromTemplate(template, p, key, n, i, me) {
    const tr = template.cloneNode(true);
    tr.removeAttribute("id");
    tr.querySelectorAll(".zenith-fwrap").forEach((c) => c.remove()); // badges from the friends feature are redrawn afterwards
    const [tc, ti] = (() => {
      const href = tr.querySelector('a[href*="/problemset/problem/"]').getAttribute("href");
      const m = href.match(/\/problemset\/problem\/(\d+)\/([^/?#]+)/);
      return [m[1], m[2]];
    })();
    for (const a of tr.querySelectorAll("a[href]")) {
      const h = a.getAttribute("href");
      if (h.includes(`/${tc}/`)) a.setAttribute("href", h.replace(`/${tc}/problem/${ti}`, `/${p.contestId}/problem/${p.index}`).replace(`/${tc}/${ti}`, `/${p.contestId}/${p.index}`));
    }
    for (const x of tr.querySelectorAll("[data-problemid], [data-contestid], [data-problemindex]")) {
      if (x.dataset.contestid) x.dataset.contestid = p.contestId;
      if (x.dataset.problemindex) x.dataset.problemindex = p.index;
    }
    const cells = nativeCells(tr);
    const idLink = cells[0].querySelector("a");
    if (idLink) idLink.textContent = key;
    const nameCell = cells[1];
    const divs = nameCell.querySelectorAll(":scope > div");
    const nameLink = (divs[0] || nameCell).querySelector("a");
    if (nameLink) nameLink.textContent = p.name;
    const tagDiv = divs[1];
    if (tagDiv) {
      tagDiv.classList.add("zenith-ptags");
      tagDiv.replaceChildren();
      p.tags.forEach((tag, k) => {
        if (k) tagDiv.append(", ");
        const ta = el("a", "notice", tag);
        ta.href = `/problemset?tags=${encodeURIComponent(tag)}`;
        ta.title = tag;
        tagDiv.append(ta);
      });
    }
    const ratingSpan = tr.querySelector(".ProblemRating");
    if (ratingSpan) {
      if (p.rating) ratingSpan.textContent = String(p.rating);
      else ratingSpan.remove();
    } else if (p.rating) {
      cells[cells.length - 2].append(el("span", "ProblemRating", String(p.rating)));
    }
    const solvedCell = cells[cells.length - 1];
    const solvedLink = solvedCell.querySelector("a");
    if (solvedLink) {
      const textNode = [...solvedLink.childNodes].reverse().find((x) => x.nodeType === 3 && /x\d+/.test(x.textContent));
      if (n) { if (textNode) textNode.textContent = textNode.textContent.replace(/x\d+/, `x${n}`); else solvedLink.append(`x${n}`); }
      else solvedLink.remove();
    }
    [...cells].forEach((c) => c.classList.toggle("dark", i % 2 === 1));
    return tr;
  }

  function plainRow(p, key, n, i, width) {
    const tr = el("tr");
    const href = `/problemset/problem/${p.contestId}/${p.index}`;
    const id = el("td", "id");
    const a1 = el("a", null, key); a1.href = href; id.append(a1);
    const name = el("td");
    const nameDiv = el("div", null);
    nameDiv.style.float = "left";
    const a2 = el("a", null, p.name); a2.href = href; nameDiv.append(a2);
    const tags = el("div", "zenith-ptags");
    tags.style.cssText = "float:right;font-size:1.1rem;padding-top:1px;text-align:right;";
    p.tags.forEach((tag, k) => { if (k) tags.append(", "); const ta = el("a", "notice", tag); ta.href = `/problemset?tags=${encodeURIComponent(tag)}`; tags.append(ta); });
    name.append(nameDiv, tags);
    const cells = [id, name];
    while (cells.length < width - 2) cells.push(el("td", "act"));
    const rating = el("td");
    if (p.rating) rating.append(el("span", "ProblemRating", String(p.rating)));
    const solved = el("td", null);
    if (n) { const s = el("a", null, `x${n}`); s.href = `/problemset/status/${p.contestId}/problem/${p.index}`; s.title = "Participants solved the problem"; solved.append(s); }
    cells.push(rating, solved);
    cells.slice(0, width).forEach((c, k) => { if (i % 2) c.classList.add("dark"); if (k === 0) c.classList.add("left"); tr.append(c); });
    tr.lastChild.classList.add("right");
    return tr;
  }

  function draw(list, solvedBy, me) {
    const t = table();
    const b = body();
    if (!t || !b) return;
    const header = t.rows[0];
    const width = (header ? nativeCells(header).length : 0) || 5;
    if (!saved) saved = [...b.children];
    // Each row is a copy of one of Codeforces' own rows with this problem's details put in, so it looks
    // and works the same (submit icon, star, rating, solved count, tags shown or hidden as you set).
    const template = saved.find((r) => r.cells && nativeCells(r).length === width && r.querySelector('a[href*="/problemset/problem/"]'));
    const showTags = cfShowsTags();
    const rows = list.slice(0, shown).map((p, i) => {
      const key = `${p.contestId}${p.index}`;
      const tr = template ? fromTemplate(template, p, key, solvedBy.get(key), i, me) : plainRow(p, key, solvedBy.get(key), i, width);
      tr.classList.remove("accepted-problem", "rejected-problem");
      if (me.solved.has(key)) tr.classList.add("accepted-problem");
      else if (me.tried.has(key)) tr.classList.add("rejected-problem");
      const tagBox = tr.querySelector(".zenith-ptags");
      if (tagBox) tagBox.style.display = showTags || me.solved.has(key) ? "" : "none";
      return tr;
    });
    b.replaceChildren(...(header ? [header] : []), ...rows);
    document.querySelector(".zenith-pmore-row")?.replaceChildren();
    if (!list.length) {
      const tr = el("tr");
      const td = el("td", "left right", "No problems match these filters.");
      td.colSpan = width;
      tr.append(td);
      b.append(tr);
    }
    document.querySelectorAll(".pagination").forEach((p) => p.classList.add("zenith-hidden"));
    note.replaceChildren(`${list.length.toLocaleString()} problem${list.length === 1 ? "" : "s"}`);
    if (shNote) shNote.textContent = shOn() ? `${list.length.toLocaleString()} problem${list.length === 1 ? "" : "s"} solved by ${sh.handle}${sh.mine ? " that you haven't solved" : ""}.` : "";
    if (list.length > shown) {
      const more = el("button", "zenith-pmore", `Show ${Math.min(PAGE, list.length - shown)} more`);
      more.type = "button";
      more.addEventListener("click", () => { shown += PAGE; draw(list, solvedBy, me); });
      const t2 = table();
      let bottom = document.querySelector(".zenith-pmore-row");
      if (!bottom) { bottom = el("div", "zenith-pmore-row"); t2?.closest(".datatable")?.after(bottom); }
      bottom.replaceChildren(more);
    }
  }

  // The little "i" note: shown by itself the first time Sharingan is switched on, closable, and always
  // there to read again by clicking the "i" next to the title.
  const INFO_KEY = "zenith-sharingan-info-seen";
  let infoOpen = false;
  let infoSeen = true; // until the saved value is read
  let shInfo = null;
  function setInfo(open) {
    infoOpen = open;
    if (shInfo) shInfo.hidden = !open;
    if (!open && !infoSeen) { infoSeen = true; Z.saveStore(INFO_KEY, true); }
  }
  function showInfoFirstTime() { if (!infoSeen) { infoOpen = true; if (shInfo) shInfo.hidden = false; } }

  // The Sharingan box: choose a user; the problemset then lists what they solved. Off by default (a setting).
  async function drawShBox(prefill) {
    if (!shBox) {
      shBox = el("div", "roundbox sidebox borderTopRound zenith-pfilter zenith-sharingan");
      const title = el("div", "caption titled", "→ Sharingan ");
      title.append(el("span", "zenith-eye"));
      const infoBtn = el("button", "zenith-sh-i", "i");
      infoBtn.type = "button";
      infoBtn.title = "What Sharingan does";
      infoBtn.addEventListener("click", () => setInfo(!infoOpen));
      title.append(infoBtn);
      shBox.append(title, el("div", "zenith-pbody"));
      Z.collapsible?.(shBox, "zenith-fold-sharingan");
      (box || document.querySelector("#sidebar"))?.after?.(shBox);
      if (!shBox.isConnected) document.querySelector("#sidebar")?.prepend(shBox);
    }
    const input = el("input", "zenith-sh-input");
    input.placeholder = "Handle, e.g. tourist";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = prefill?.handle || sh.handle || "";
    const mine = el("input");
    mine.type = "checkbox";
    mine.checked = !!(prefill ? prefill.mine : sh.mine);
    const mineLabel = el("label", "zenith-sh-mine");
    mineLabel.append(mine, " Only problems I haven't solved");
    const apply = el("input", "zenith-papply");
    apply.type = "submit";
    apply.value = "Show";
    const clear = el("a", "zenith-pclear", "Clear");
    clear.href = "#";
    shNote = el("div", "zenith-pnote");
    const foot = el("div", "zenith-pfoot");
    foot.append(apply);
    if (sh.handle) {
      // An on/off switch that keeps the handle, so you can flip between their list and the normal one.
      const power = el("label", "zenith-sh-power");
      const sw = el("input");
      sw.type = "checkbox";
      sw.checked = !!sh.on;
      sw.addEventListener("change", () => {
        sh = { ...sh, on: sw.checked };
        shown = PAGE;
        Z.saveStore(SH_STORE, sh);
        run();
        if (shNote && !sh.on) shNote.textContent = `${sh.handle} is saved; switch Sharingan on to use their list.`;
      });
      sw.className = "zenith-sh-switch";
      sw.title = "Sharingan on or off";
      sw.addEventListener("change", () => { if (sw.checked) showInfoFirstTime(); });
      power.append(sw);
      foot.append(power, clear);
    }
    const form = el("form");
    shInfo = el("div", "zenith-sh-info");
    shInfo.hidden = !infoOpen;
    const infoText = el("span", null, "Sharingan reads the user's public submissions, so hidden ones can't be seen. The first look-up takes a few seconds. It works on the regular problemset, and every filter on the page still applies on top of their list.");
    const infoClose = el("button", "zenith-sh-x", "×");
    infoClose.type = "button";
    infoClose.title = "Hide this (click the i beside the title to read it again)";
    infoClose.addEventListener("click", () => setInfo(false));
    shInfo.append(infoText, infoClose);
    form.append(shInfo, input, mineLabel, foot, shNote);
    shBox.querySelector(".zenith-pbody").replaceChildren(form);
    shBox.hidden = !settings.sharingan;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const typed = input.value.trim();
      if (!typed) return;
      apply.disabled = true;
      shNote.textContent = "Looking for that user…";
      try {
        const [user] = await Z.cfApi("user.info", { handles: typed });
        sh = { handle: user.handle, mine: mine.checked, on: true };
        showInfoFirstTime();
        shown = PAGE;
        Z.saveStore(SH_STORE, { ...sh, on: true });
        drawShBox();
        run();
      } catch (error) {
        // Only a real "not found" is called that; a busy API or no connection says so.
        shNote.textContent = /not found/i.test(error.message) ? `No Codeforces user called ${typed}.` : `Couldn't check ${typed}: ${error.message}`;
        apply.disabled = false;
      }
    });
    clear.addEventListener("click", (e) => {
      e.preventDefault();
      sh = { handle: "", mine: false, on: false };
      headSort = ""; headCol = "";
      Z.saveStore(SH_STORE, { ...sh, on: false });
      shown = PAGE;
      drawShBox({ handle: "", mine: false });
      run();
    });
  }

  // Codeforces' column buttons (difficulty, solved count...) reload the page with ?order=..., which would
  // throw away the rewritten table. While it is rewritten they sort it in place instead.
  document.addEventListener("click", (e) => {
    if (!active() || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const link = e.target.closest?.("table.problems th a[href*='order=']");
    if (!link) return;
    const order = new URL(link.href, location.href).searchParams.get("order") || "";
    const m = order.match(/^BY_(ID|RATING|SOLVED|NAME|[A-Z]+?)_(ASC|DESC)$/i) || order.match(/^(ID|RATING|SOLVED|NAME)_?(ASC|DESC)?$/i);
    const key = m ? `${m[1].toLowerCase()}-${(m[2] || "asc").toLowerCase()}` : "";
    if (!/^(id|rating|solved|name)-(asc|desc)$/.test(key)) return; // a sort we can't do here: let Codeforces load it
    e.preventDefault();
    e.stopPropagation();
    // Like Codeforces' own buttons: the first press sorts the way the button says, pressing the same
    // column again flips the direction.
    const [col, dir] = key.split("-");
    headSort = col === headCol ? `${col}-${headSort.endsWith("asc") ? "desc" : "asc"}` : key;
    headCol = col;
    link.title = headSort.endsWith("asc") ? "Sorted low to high; press again to flip" : "Sorted high to low; press again to flip";
    shown = PAGE;
    run();
  }, true);

  // While Sharingan is on, Codeforces' own "Filter Problems" Apply would reload the page. It filters the
  // list in place instead, and the address still changes, so reloading or sharing it gives the same view.
  function applyInPlace(e) {
    const form = e.target.closest?.("form");
    if (!shOn() || !form?.querySelector('[name="minDifficulty"]')) return;
    if (e.type === "click" && !e.target.closest('input[type="submit"], button[type="submit"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const value = (n) => form.querySelector(`[name="${n}"]`)?.value.trim() || "";
    const min = value("minDifficulty"), max = value("maxDifficulty");
    const chosen = [...(form.closest(".roundbox") || form).querySelectorAll('[class*="tagBoxItem"][data-name]')].map((x) => x.dataset.name).filter(Boolean);
    const tags = [...new Set(chosen), ...(min || max ? [`${min}-${max}`] : [])];
    history.pushState(null, "", tags.length ? `/problemset?tags=${encodeURIComponent(tags.join(","))}` : "/problemset");
    shown = PAGE;
    run();
  }
  document.addEventListener("click", applyInPlace, true);
  document.addEventListener("submit", applyInPlace, true);
  window.addEventListener("popstate", () => { if (active()) run(); });

  async function start() {
    if (!table()) return;
    watchCfSettings();
    const old = (await Z.loadStore(STORE)) || {};
    // The table stays as Codeforces draws it, whatever you picked before; your last choices are only
    // put back into the boxes, and sorting starts when you press Apply.
    prefill = { div: old.div || (Array.isArray(old.divs) ? old.divs[0] : "") || "", letters: Array.isArray(old.letters) ? old.letters : [], sort: old.sort || "new", hideSolved: false };
    drawBox();
    // Sharingan stays on once you've pressed Show: Codeforces' own filters, sorting and pages reload the
    // page, and the list should still be that user's. Clear turns it off. (The picker above stays idle.)
    infoSeen = !!(await Z.loadStore(INFO_KEY));
    const savedSh = (await Z.loadStore(SH_STORE)) || null;
    if (savedSh?.handle && settings.sharingan) {
      sh = { handle: savedSh.handle, mine: !!savedSh.mine, on: !!savedSh.on };
      drawShBox();
      if (sh.on) run();
    } else drawShBox(savedSh);
  }

  Z.loadSettings().then((s) => { settings = s; start(); });
  Z.onSettingsChange((s) => { settings = s; if (box) { box.hidden = !s.problemFilter; if (shBox) shBox.hidden = !s.sharingan; run(); } });
})();
