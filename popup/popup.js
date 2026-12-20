// CF Infinity Quick Popup: This page, Contests, and Friends tabs.
(() => {
  const ZC = globalThis.ZenithContests;
  const SETTINGS_KEY = "zenith-settings";
  const TIMERS_KEY = "zenith-timers";
  const TRACKED_KEY = "zenith-tracker-extra";
  const TRACKER_CACHE_KEY = "zenith-tracker-cache";
  const ONLINE_CACHE_KEY = "zenith-friends-online";
  const PENDING_PERM_KEY = "zenith-pending-perm";
  const ONLINE_NOW_S = 5 * 60;

  const DEFAULTS = {
    toolbarIcon: "full",
    contestReminders: false,
    liveGraph: true,
    standingsPerf: true,
    standingsDelta: true,
    standingsRank: true,
    collegeStandings: true,
    profileAnalytics: false,
    ratingCompare: true,
    solveStreak: true,
    problemHelper: true,
    hideTags: true,
    problemRating: true,
    showTimer: false,
    timerAutoStart: true,
    darkMode: false,
    problemFilter: true,
    friendsSubmissions: true,
    customRun: true,
    sendToEditor: true,
    cphSubmit: false,
    friendsColumn: false,
    editorFocus: true,
    hideListTag: true,
    sharingan: false,
    hackStandings: false,
    friendsOnline: true
  };

  const $ = (id) => document.getElementById(id);
  const storageGet = (keys) => new Promise((resolve) => {
    try { chrome.storage.local.get(keys, (res) => resolve(res || {})); } catch { resolve({}); }
  });
  const storageSet = (obj) => new Promise((resolve) => {
    try { chrome.storage.local.set(obj, resolve); } catch { resolve(); }
  });
  const storageRemove = (keys) => new Promise((resolve) => {
    try { chrome.storage.local.remove(keys, resolve); } catch { resolve(); }
  });
  const sendRuntimeMessage = (msg) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(res || null);
      });
    } catch { resolve(null); }
  });
  const sendTabMessage = (tabId, msg) => new Promise((resolve) => {
    if (tabId == null) { resolve(null); return; }
    try {
      chrome.tabs.sendMessage(tabId, msg, (res) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(res || null);
      });
    } catch { resolve(null); }
  });
  const permissionsContains = (query) => new Promise((resolve) => {
    try {
      if (!chrome.permissions?.contains) { resolve(true); return; }
      chrome.permissions.contains(query, (ok) => resolve(!!ok));
    } catch { resolve(false); }
  });
  const permissionsRequest = (query) => new Promise((resolve) => {
    try {
      if (!chrome.permissions?.request) { resolve(true); return; }
      chrome.permissions.request(query, (ok) => resolve(!!ok));
    } catch { resolve(false); }
  });

  const isDarkTheme = () => window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const DARK_BANDS = [
    [3000, "#ff5c5c"], [2400, "#ff5c5c"], [2100, "#ff9e3b"], [1900, "#c77dff"],
    [1600, "#4c8df6"], [1400, "#2ec4b6"], [1200, "#4caf50"], [-Infinity, "#9aa0a6"]
  ];
  const LIGHT_BANDS = [
    [3000, "#ff0000"], [2400, "#ff0000"], [2100, "#ff8c00"], [1900, "#aa00aa"],
    [1600, "#0000ff"], [1400, "#03a89e"], [1200, "#008000"], [-Infinity, "#808080"]
  ];
  const colorOf = (r) => {
    if (r == null) return "inherit";
    return (isDarkTheme() ? DARK_BANDS : LIGHT_BANDS).find(([from]) => r >= from)[1];
  };

  let activeTabName = "page"; // "page" | "contests" | "friends"
  let activeBrowserTab = null;
  let pageCtx = { kind: "off", subtitle: "codeforces.com" };
  let problemInfo = null;
  let settings = { ...DEFAULTS };
  let prefs = ZC.mergePrefs(null);
  let contestCache = { updatedAt: 0, contests: [], errors: {} };
  let timersMap = {};
  let trackedHandles = [];
  let trackerCache = {};
  let onlineCache = null;
  const grantedOrigins = new Set();
  let hasNotifPermission = false;
  let timerTick = 0;

  function openFullPage(tab) {
    const hash = tab === "contests" ? "contests" : tab === "friends" ? "friends" : "features";
    sendRuntimeMessage({ type: "zenith-open-settings", tab: hash });
    window.close();
  }

  function openUrl(url) {
    chrome.tabs.create({ url });
    window.close();
  }

  function detectPageContext(tab) {
    const raw = tab?.url || "";
    if (!raw) return { kind: "off", subtitle: "Browser page" };
    let u;
    try { u = new URL(raw); } catch { return { kind: "off", subtitle: "Browser page" }; }
    const host = u.hostname.replace(/^www\./i, "");
    if (!/(^|\.)codeforces\.com$/i.test(host)) {
      return { kind: "off", subtitle: host || "Browser page" };
    }
    const p = u.pathname;
    const probMatch = p.match(/^\/(?:contest|gym)\/(\d+)\/problem\/(\w+)/) || p.match(/^\/problemset\/problem\/(\d+)\/(\w+)/);
    if (probMatch) {
      const code = `${probMatch[1]}${probMatch[2].toUpperCase()}`;
      return { kind: "problem", problemKey: `${probMatch[1]}-${probMatch[2].toUpperCase()}`, code, subtitle: `codeforces.com · Problem ${code}` };
    }
    if (/^\/problemset/.test(p)) return { kind: "problemset", subtitle: "codeforces.com · Problemset" };
    if (/^\/contest\/\d+\/(?:standings|room)/.test(p)) return { kind: "standings", subtitle: "codeforces.com · Standings" };
    const contestMatch = p.match(/^\/contest\/(\d+)/);
    if (contestMatch) return { kind: "contest", subtitle: `codeforces.com · Contest ${contestMatch[1]}` };
    if (/^\/profile\//.test(p)) return { kind: "profile", subtitle: "codeforces.com · Profile" };
    return { kind: "other-cf", subtitle: "codeforces.com" };
  }

  function fmtTimer(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    return `${h ? `${h}:` : ""}${String(mm).padStart(h ? 2 : 1, "0")}:${String(ss).padStart(2, "0")}`;
  }

  function timerValues(t) {
    const now = Date.now();
    const base = t || { elapsed: 0, startedAt: null, phase: "logic", logicElapsed: 0, codeElapsed: 0 };
    const delta = base.startedAt ? Math.max(0, now - base.startedAt) : 0;
    const total = (Number(base.elapsed) || 0) + delta;
    const phase = base.phase === "code" ? "code" : "logic";
    const logic = (base.logicElapsed != null ? Number(base.logicElapsed) || 0 : Number(base.elapsed) || 0) + (phase === "logic" ? delta : 0);
    const code = (Number(base.codeElapsed) || 0) + (phase === "code" ? delta : 0);
    return { total, logic, code, phase, running: !!base.startedAt };
  }

  async function saveSetting(key, val) {
    const stored = await storageGet([SETTINGS_KEY]);
    settings = { ...DEFAULTS, ...(stored[SETTINGS_KEY] || {}), [key]: val };
    await storageSet({ [SETTINGS_KEY]: settings });
  }

  async function savePrefs(nextPrefs) {
    prefs = ZC.mergePrefs(nextPrefs);
    await storageSet({ [ZC.CONTESTS_PREFS_KEY]: prefs });
    sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
  }

  function alertsActive() {
    return settings.contestReminders === true && hasNotifPermission;
  }

  function isContestAlerted(c) {
    if (!alertsActive() || !prefs.notifyTimings.length) return false;
    if (prefs.mutedContests[c.id]) return false;
    return !!(prefs.notifyPlatforms[c.platform] || prefs.customReminders[c.id]);
  }

  async function toggleContestRemind(contest, enabled) {
    if (enabled && !alertsActive()) {
      await storageSet({ [PENDING_PERM_KEY]: { type: "notifications", at: Date.now() } });
      const ok = await permissionsRequest({ permissions: ["notifications"] });
      await storageRemove(PENDING_PERM_KEY);
      if (!ok) {
        renderActiveTab();
        return;
      }
      hasNotifPermission = true;
      await saveSetting("contestReminders", true);
    }
    const next = {
      ...prefs,
      mutedContests: { ...prefs.mutedContests },
      customReminders: { ...prefs.customReminders }
    };
    if (!next.notifyTimings.length) next.notifyTimings = [30];
    if (enabled) {
      delete next.mutedContests[contest.id];
      if (!next.notifyPlatforms[contest.platform]) next.customReminders[contest.id] = contest;
    } else {
      if (next.notifyPlatforms[contest.platform]) next.mutedContests[contest.id] = contest.endTimeMs;
      delete next.customReminders[contest.id];
    }
    await savePrefs(next);
    renderActiveTab();
  }

  function formatShortCountdown(targetMs, nowMs) {
    const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const d = Math.floor(diffSec / 86400);
    const h = Math.floor((diffSec % 86400) / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const pad = (n) => String(n).padStart(2, "0");
    if (d > 0) return `in ${d}d ${pad(h)}h`;
    if (h > 0) return `in ${h}h ${pad(m)}m`;
    return `in ${Math.max(1, m)}m`;
  }

  function formatDayTime(ms) {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: prefs.timeFormat !== "24h"
    }).format(ms);
  }

  function makeSwitchRow(title, sub, key, onToggle) {
    const row = document.createElement("div");
    row.className = "list-row";
    const text = document.createElement("div");
    text.className = "row-text";
    const t = document.createElement("div");
    t.className = "row-title";
    t.textContent = title;
    const s = document.createElement("div");
    s.className = "row-sub";
    s.textContent = sub;
    text.append(t, s);

    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.className = "switch";
    sw.checked = !!settings[key];
    sw.addEventListener("change", async () => {
      await saveSetting(key, sw.checked);
      if (onToggle) onToggle(sw.checked, s);
      updateOnCount();
    });
    row.append(text, sw);
    return row;
  }

  function updateOnCount() {
    const badge = document.getElementById("working-on-count");
    if (!badge) return;
    const switches = [...document.querySelectorAll("#working-card .switch")];
    const onCount = switches.filter((el) => el.checked).length;
    badge.textContent = `${onCount} on`;
  }

  // ---- Render: This page (Popup A / B / other CF pages) ----
  function renderPageView() {
    const root = $("view-page");
    root.replaceChildren();

    if (pageCtx.kind === "off") {
      // Popup B: Off Codeforces
      const offCard = document.createElement("div");
      offCard.className = "card off-card";
      const h = document.createElement("div");
      h.className = "off-title";
      h.textContent = "CF Infinity works on Codeforces pages";
      const p = document.createElement("p");
      p.className = "off-desc";
      p.textContent = "Open Codeforces to see what it's doing on each page.";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-primary";
      btn.textContent = "Open Codeforces";
      btn.addEventListener("click", () => openUrl("https://codeforces.com"));
      offCard.append(h, p, btn);
      root.append(offCard);

      // Pick up where you left off
      const wrap = document.createElement("div");
      wrap.className = "sec-wrap";
      const head = document.createElement("div");
      head.className = "sec-head";
      const st = document.createElement("span");
      st.className = "sec-title";
      st.textContent = "Pick up where you left off";
      head.append(st);

      const resumeCard = document.createElement("div");
      resumeCard.className = "card";

      const timerEntries = Object.entries(timersMap || {})
        .filter(([, v]) => v && (v.elapsed > 0 || v.startedAt))
        .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

      if (timerEntries.length) {
        const [probKey, tObj] = timerEntries[0];
        const tv = timerValues(tObj);
        const row = document.createElement("div");
        row.className = "list-row";
        const text = document.createElement("div");
        text.className = "row-text";
        const rt = document.createElement("div");
        rt.className = "row-title";
        rt.textContent = tObj.title || probKey.replace("-", "");
        const rs = document.createElement("div");
        rs.className = "row-sub";
        rs.textContent = tv.running ? `Timer running at ${fmtTimer(tv.total)}` : `Timer paused at ${fmtTimer(tv.total)}`;
        text.append(rt, rs);

        const cont = document.createElement("button");
        cont.type = "button";
        cont.className = "pill-btn";
        cont.textContent = "Continue";
        const targetUrl = tObj.url || (() => {
          const [cid, idx] = probKey.split("-");
          return `https://codeforces.com/contest/${cid}/problem/${idx}`;
        })();
        cont.addEventListener("click", () => openUrl(targetUrl));
        row.append(text, cont);
        resumeCard.append(row);
      } else {
        const row = document.createElement("div");
        row.className = "list-row";
        const text = document.createElement("div");
        text.className = "row-text";
        const rt = document.createElement("div");
        rt.className = "row-title";
        rt.textContent = "Codeforces Problemset";
        const rs = document.createElement("div");
        rs.className = "row-sub";
        rs.textContent = "Pick a problem to start practicing";
        text.append(rt, rs);
        const open = document.createElement("button");
        open.type = "button";
        open.className = "pill-btn";
        open.textContent = "Open";
        open.addEventListener("click", () => openUrl("https://codeforces.com/problemset"));
        row.append(text, open);
        resumeCard.append(row);
      }

      const now = Date.now();
      const nextContest = (contestCache.contests || [])
        .filter((c) => c.startTimeMs > now && prefs.platforms[c.platform] && grantedOrigins.has(c.platform))
        .sort((a, b) => a.startTimeMs - b.startTimeMs)[0];

      if (nextContest) {
        const row = document.createElement("div");
        row.className = "list-row";
        const text = document.createElement("div");
        text.className = "row-text";
        const rt = document.createElement("a");
        rt.className = "row-title";
        rt.href = nextContest.url;
        rt.target = "_blank";
        rt.rel = "noopener";
        rt.textContent = `Next: ${nextContest.name}`;
        const rs = document.createElement("div");
        rs.className = "row-sub";
        rs.textContent = `${formatShortCountdown(nextContest.startTimeMs, now).replace(/^in/, "In")} · ${formatDayTime(nextContest.startTimeMs)}`;
        text.append(rt, rs);

        const active = isContestAlerted(nextContest);
        const rem = document.createElement("button");
        rem.type = "button";
        rem.className = active ? "action-muted" : "action-link";
        rem.textContent = active ? "Reminded ✓" : "Remind";
        rem.addEventListener("click", () => toggleContestRemind(nextContest, !active));
        row.append(text, rem);
        resumeCard.append(row);
      }

      wrap.append(head, resumeCard);
      root.append(wrap);
      return;
    }

    if (pageCtx.kind === "problem") {
      // Popup A: Problem page
      const timerData = problemInfo?.timer || timersMap[pageCtx.problemKey] || { elapsed: 0, startedAt: null, phase: "logic", logicElapsed: 0, codeElapsed: 0 };
      const tv = timerValues(timerData);

      const tCard = document.createElement("div");
      tCard.className = "card timer-card";

      const tRow = document.createElement("div");
      tRow.className = "timer-row";
      const tLeft = document.createElement("div");
      const clock = document.createElement("div");
      clock.id = "popup-timer-clock";
      clock.className = "timer-clock";
      clock.textContent = fmtTimer(tv.total);
      const tSub = document.createElement("div");
      tSub.id = "popup-timer-sub";
      tSub.className = "timer-sub";
      const statusWord = problemInfo?.state === "solved" ? "solved" : tv.running ? "running" : tv.total > 0 ? "paused" : "ready";
      tSub.textContent = `Logic ${fmtTimer(tv.logic)} · code ${fmtTimer(tv.code)} · ${statusWord}`;
      tLeft.append(clock, tSub);

      const pauseBtn = document.createElement("button");
      pauseBtn.type = "button";
      pauseBtn.id = "popup-timer-toggle";
      pauseBtn.className = "pill-btn";
      pauseBtn.textContent = tv.running ? "Pause" : tv.total > 0 ? "Resume" : "Start";
      pauseBtn.addEventListener("click", async () => {
        const res = await sendTabMessage(activeBrowserTab?.id, { type: "zenith-popup-timer-toggle" });
        if (res?.timer) {
          if (problemInfo) problemInfo.timer = res.timer;
          timersMap[pageCtx.problemKey] = res.timer;
          renderPageView();
        }
      });
      tRow.append(tLeft, pauseBtn);

      const actions = document.createElement("div");
      actions.className = "timer-actions";

      const logicBtn = document.createElement("button");
      logicBtn.type = "button";
      logicBtn.className = tv.phase === "code" ? "pill-btn" : "btn-primary";
      logicBtn.textContent = tv.phase === "code" ? "Back to logic" : "Got the logic";
      logicBtn.addEventListener("click", async () => {
        const res = await sendTabMessage(activeBrowserTab?.id, { type: "zenith-popup-timer-logic" });
        if (res?.timer) {
          if (problemInfo) problemInfo.timer = res.timer;
          timersMap[pageCtx.problemKey] = res.timer;
          renderPageView();
        }
      });

      const editorBtn = document.createElement("button");
      editorBtn.type = "button";
      editorBtn.className = "pill-btn";
      editorBtn.textContent = "Open editor";
      editorBtn.addEventListener("click", async () => {
        if (!settings.customRun) await saveSetting("customRun", true);
        await sendTabMessage(activeBrowserTab?.id, { type: "zenith-popup-open-editor" });
        window.close();
      });

      const cphBtn = document.createElement("button");
      cphBtn.type = "button";
      cphBtn.className = "pill-btn";
      cphBtn.textContent = "Send to cph";
      cphBtn.addEventListener("click", async () => {
        cphBtn.disabled = true;
        cphBtn.textContent = "Sending…";
        const res = await sendTabMessage(activeBrowserTab?.id, { type: "zenith-popup-send-cph" });
        cphBtn.textContent = res?.ports?.length ? "Sent ✓" : "No editor";
        setTimeout(() => {
          cphBtn.disabled = false;
          cphBtn.textContent = "Send to cph";
        }, 1600);
      });

      actions.append(logicBtn, editorBtn, cphBtn);
      tCard.append(tRow, actions);
      root.append(tCard);

      // Working on this page
      const wrap = document.createElement("div");
      wrap.className = "sec-wrap";
      const head = document.createElement("div");
      head.className = "sec-head";
      const st = document.createElement("span");
      st.className = "sec-title";
      st.textContent = "Working on this page";
      const onBadge = document.createElement("span");
      onBadge.id = "working-on-count";
      onBadge.className = "sec-count-on";
      head.append(st, onBadge);

      const card = document.createElement("div");
      card.id = "working-card";
      card.className = "card";

      // Row 1: Problem rating (Reveal)
      const rRow = document.createElement("div");
      rRow.className = "list-row";
      const rText = document.createElement("div");
      rText.className = "row-text";
      const rTitle = document.createElement("div");
      rTitle.className = "row-title";
      rTitle.textContent = "Problem rating";
      const rSub = document.createElement("div");
      rSub.className = "row-sub";
      const updateRatingSub = () => {
        if (!settings.hideTags) {
          rSub.textContent = problemInfo?.rating ? `Rating: ${problemInfo.rating}` : "Shown on this problem";
        } else if (problemInfo?.ratingShown) {
          rSub.textContent = problemInfo.rating ? `Rating: ${problemInfo.rating}` : "Not rated yet";
        } else {
          rSub.textContent = "Hidden until you reveal it";
        }
      };
      updateRatingSub();
      rText.append(rTitle, rSub);

      const revealBtn = document.createElement("button");
      revealBtn.type = "button";
      revealBtn.className = "action-link";
      revealBtn.textContent = !settings.hideTags ? "" : problemInfo?.ratingShown ? "Hide" : "Reveal";
      revealBtn.hidden = !settings.hideTags;
      revealBtn.addEventListener("click", async () => {
        const res = await sendTabMessage(activeBrowserTab?.id, { type: "zenith-popup-reveal-rating" });
        if (res) {
          if (problemInfo) {
            problemInfo.rating = res.rating;
            problemInfo.ratingShown = res.ratingShown;
          }
          revealBtn.textContent = res.ratingShown ? "Hide" : "Reveal";
          updateRatingSub();
        }
      });
      rRow.append(rText, revealBtn);
      card.append(rRow);

      // Row 2: Your progress box
      const stateText = problemInfo?.state === "solved"
        ? "Solved ✓"
        : problemInfo?.state === "tried"
          ? "Tried, not accepted yet"
          : problemInfo?.state === "new"
            ? "Not submitted yet"
            : "Sidebar progress box";
      card.append(makeSwitchRow("Your progress box", stateText, "problemHelper"));

      // Row 3: Hide tags and difficulty
      card.append(makeSwitchRow(
        "Hide tags and difficulty",
        settings.hideTags ? "Tags hidden on this problem" : "Tags visible on this problem",
        "hideTags",
        (checked, subEl) => {
          subEl.textContent = checked ? "Tags hidden on this problem" : "Tags visible on this problem";
          revealBtn.hidden = !checked;
          updateRatingSub();
        }
      ));

      // Row 4: Friends' submissions
      const solvedN = problemInfo?.friendsSolvedCount ?? 0;
      const totalFriends = trackedHandles.length;
      const friendsSub = totalFriends
        ? `${solvedN} of your ${totalFriends} friends solved it`
        : "No friends tracked yet";
      card.append(makeSwitchRow("Friends' submissions", friendsSub, "friendsSubmissions"));

      // Row 5: Focus mode
      card.append(makeSwitchRow("Focus mode", "For the side editor", "editorFocus"));

      wrap.append(head, card);
      root.append(wrap);
      updateOnCount();
      return;
    }

    // Other Codeforces pages (Problemset, Standings, Profile, Contest, Home)
    const wrap = document.createElement("div");
    wrap.className = "sec-wrap";
    const head = document.createElement("div");
    head.className = "sec-head";
    const st = document.createElement("span");
    st.className = "sec-title";
    st.textContent = "Working on this page";
    const onBadge = document.createElement("span");
    onBadge.id = "working-on-count";
    onBadge.className = "sec-count-on";
    head.append(st, onBadge);

    const card = document.createElement("div");
    card.id = "working-card";
    card.className = "card";

    if (pageCtx.kind === "problemset") {
      card.append(
        makeSwitchRow("Problemset filters", "Filter by division and problem index", "problemFilter"),
        makeSwitchRow("Sharingan", "Show only problems a chosen user solved", "sharingan"),
        makeSwitchRow("Problem ratings", "Show ratings in the problem table", "problemRating"),
        makeSwitchRow("Friends on the problemset", `${trackedHandles.length} friends tracked`, "friendsColumn"),
        makeSwitchRow("Dark mode", "Dark theme on Codeforces", "darkMode")
      );
    } else if (pageCtx.kind === "standings") {
      card.append(
        makeSwitchRow("Π performance", "Performance rating per contestant", "standingsPerf"),
        makeSwitchRow("Δ rating change", "Predicted rating change column", "standingsDelta"),
        makeSwitchRow("⮭ Rank up", "Points needed for next rank", "standingsRank"),
        makeSwitchRow("Hack standings", "Hackers leaderboard tab", "hackStandings"),
        makeSwitchRow("College and country standings", "Filter standings by org or country", "collegeStandings"),
        makeSwitchRow("Dark mode", "Dark theme on Codeforces", "darkMode")
      );
    } else if (pageCtx.kind === "profile") {
      card.append(
        makeSwitchRow("Analytics charts", "Heatmap, problem ratings and tags", "profileAnalytics"),
        makeSwitchRow("Compare users", "Overlay handles on rating graph", "ratingCompare"),
        makeSwitchRow("Solve streak 🔥", "Consecutive days with an AC", "solveStreak"),
        makeSwitchRow("Friends online", "Show active friends on your profile", "friendsOnline"),
        makeSwitchRow("Dark mode", "Dark theme on Codeforces", "darkMode")
      );
    } else if (pageCtx.kind === "contest") {
      card.append(
        makeSwitchRow("Live rating graph", "Predicted rating over contest time", "liveGraph"),
        makeSwitchRow("Dark mode", "Dark theme on Codeforces", "darkMode")
      );
    } else {
      card.append(
        makeSwitchRow("Dark mode", "Dark theme on Codeforces", "darkMode"),
        makeSwitchRow("Problem ratings", "Show ratings on problems and lists", "problemRating"),
        makeSwitchRow("Friends online", `${trackedHandles.length} friends tracked`, "friendsOnline")
      );
    }

    wrap.append(head, card);
    root.append(wrap);
    updateOnCount();
  }

  // ---- Render: Contests tab (Popup C) ----
  function renderContestsView() {
    const root = $("view-contests");
    root.replaceChildren();
    const now = Date.now();
    const enabledPlats = ZC.PLATFORMS.filter((p) => prefs.platforms[p.id] && grantedOrigins.has(p.id));
    const upcoming = (contestCache.contests || []).filter((c) => c.endTimeMs > now && prefs.platforms[c.platform] && grantedOrigins.has(c.platform));

    for (const p of enabledPlats) {
      const list = upcoming.filter((c) => c.platform === p.id).slice(0, enabledPlats.length === 1 ? 4 : 3);
      const wrap = document.createElement("div");
      wrap.className = "sec-wrap";

      const head = document.createElement("div");
      head.className = "sec-head";
      const st = document.createElement("span");
      st.className = "sec-title";
      st.textContent = p.name;
      const right = document.createElement("span");
      right.className = "sec-right-muted";
      right.textContent = "Remind";
      head.append(st, right);

      const card = document.createElement("div");
      card.className = "card";

      if (!list.length) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = contestCache.updatedAt ? `No upcoming ${p.name} contests.` : "Loading contests…";
        card.append(empty);
      } else {
        for (const c of list) {
          const row = document.createElement("div");
          row.className = "list-row";
          const text = document.createElement("div");
          text.className = "row-text";
          const title = document.createElement("a");
          title.className = "row-title";
          title.href = c.url;
          title.target = "_blank";
          title.rel = "noopener";
          title.textContent = c.name;
          const sub = document.createElement("div");
          sub.className = "row-sub";
          const isLive = c.startTimeMs <= now;
          sub.textContent = isLive
            ? `LIVE · ends ${ZC.formatCountdown(c.endTimeMs, now)}`
            : `${formatShortCountdown(c.startTimeMs, now)} · ${formatDayTime(c.startTimeMs)}`;
          text.append(title, sub);

          const sw = document.createElement("input");
          sw.type = "checkbox";
          sw.className = "switch";
          sw.checked = isContestAlerted(c);
          sw.addEventListener("change", () => toggleContestRemind(c, sw.checked));
          row.append(text, sw);
          card.append(row);
        }
      }
      wrap.append(head, card);
      root.append(wrap);
    }

    const otherEnabled = enabledPlats.filter((p) => p.id !== "codeforces");
    const subcard = document.createElement("div");
    subcard.className = "subcard";
    const subText = document.createElement("div");
    subText.className = "row-text";
    const subTitle = document.createElement("div");
    subTitle.className = "row-title";
    subTitle.style.fontSize = "12px";
    subTitle.textContent = otherEnabled.length
      ? `${otherEnabled.length} other platform${otherEnabled.length === 1 ? "" : "s"} active`
      : "Other platforms are off";
    const subDesc = document.createElement("div");
    subDesc.className = "row-sub";
    subDesc.textContent = otherEnabled.length
      ? otherEnabled.map((p) => p.name).join(", ")
      : "CodeChef, AtCoder, LeetCode";
    subText.append(subTitle, subDesc);

    const choose = document.createElement("a");
    choose.className = "action-link";
    choose.href = "#";
    choose.textContent = otherEnabled.length ? "Manage ↗" : "Choose ↗";
    choose.addEventListener("click", (e) => { e.preventDefault(); openFullPage("contests"); });
    subcard.append(subText, choose);
    root.append(subcard);
  }

  // ---- Render: Friends tab (Popup D) ----
  function renderFriendsView() {
    const root = $("view-friends");
    root.replaceChildren();
    const nowSec = Date.now() / 1000;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todaySec = todayStart.getTime() / 1000;

    // Merge onlineCache.rows + trackerCache for rich friend info
    const onlineRows = Array.isArray(onlineCache?.rows) ? onlineCache.rows : [];
    const byHandle = new Map();

    for (const h of trackedHandles) {
      const k = h.toLowerCase();
      const tc = trackerCache[k];
      byHandle.set(k, {
        handle: h,
        rating: null,
        seen: tc?.seen || 0,
        solves: tc?.solves || []
      });
    }
    for (const r of onlineRows) {
      const k = r.handle.toLowerCase();
      const prev = byHandle.get(k) || { handle: r.handle, rating: null, seen: 0, solves: [] };
      const liveEntry = onlineCache?.live?.[k];
      const seen = liveEntry?.seen ?? r.seen ?? prev.seen;
      byHandle.set(k, { ...prev, handle: r.handle, rating: r.rating ?? prev.rating, seen });
    }

    const all = [...byHandle.values()];
    const online = all
      .filter((f) => f.seen && (nowSec - f.seen <= ONLINE_NOW_S))
      .sort((a, b) => b.seen - a.seen);

    const solvedTodayCount = all.filter((f) => f.solves?.some((s) => s.t >= todaySec)).length;

    const wrap = document.createElement("div");
    wrap.className = "sec-wrap";
    const head = document.createElement("div");
    head.className = "sec-head";
    const st = document.createElement("span");
    st.className = "sec-title";
    st.textContent = `Online now · ${online.length}`;
    head.append(st);

    const card = document.createElement("div");
    card.className = "card";

    if (!trackedHandles.length) {
      const empty = document.createElement("div");
      empty.className = "empty-card";
      empty.textContent = "No friends tracked yet. Open Manage friends to add handles.";
      card.append(empty);
    } else if (!online.length) {
      const empty = document.createElement("div");
      empty.className = "empty-card";
      empty.textContent = "None of your tracked friends are online right now.";
      card.append(empty);
    } else {
      for (const f of online.slice(0, 6)) {
        const row = document.createElement("div");
        row.className = "list-row";
        const text = document.createElement("div");
        text.className = "row-text";

        const name = document.createElement("a");
        name.className = "row-title";
        name.href = `https://codeforces.com/profile/${encodeURIComponent(f.handle)}`;
        name.target = "_blank";
        name.rel = "noopener";
        name.textContent = f.handle;
        name.style.color = colorOf(f.rating);

        const sub = document.createElement("div");
        sub.className = "row-sub";
        const latestSolve = f.solves?.[0];
        let activity = "online now";
        if (latestSolve && nowSec - latestSolve.t < 3600) {
          activity = `solved ${latestSolve.p.contestId}${latestSolve.p.index} recently`;
        }
        sub.textContent = f.rating != null ? `${f.rating} · ${activity}` : activity;
        text.append(name, sub);

        const prof = document.createElement("a");
        prof.className = "action-muted";
        prof.href = `https://codeforces.com/profile/${encodeURIComponent(f.handle)}`;
        prof.target = "_blank";
        prof.rel = "noopener";
        prof.textContent = "Profile ↗";

        row.append(text, prof);
        card.append(row);
      }
    }

    wrap.append(head, card);
    root.append(wrap);

    const summary = document.createElement("div");
    summary.className = "summary-line";
    summary.textContent = `${trackedHandles.length} friend${trackedHandles.length === 1 ? "" : "s"} tracked · ${solvedTodayCount} solved today`;
    root.append(summary);
  }

  // ---- Tab switching & footer ----
  function updateFooterLink() {
    const link = $("footer-primary");
    if (activeTabName === "contests") {
      link.textContent = "All contests ↗";
    } else if (activeTabName === "friends") {
      link.textContent = "Manage friends ↗";
    } else {
      link.textContent = "All 27 features ↗";
    }
  }

  function renderActiveTab() {
    $("view-page").hidden = activeTabName !== "page";
    $("view-contests").hidden = activeTabName !== "contests";
    $("view-friends").hidden = activeTabName !== "friends";
    updateFooterLink();

    if (activeTabName === "page") renderPageView();
    else if (activeTabName === "contests") renderContestsView();
    else if (activeTabName === "friends") renderFriendsView();
  }

  for (const btn of document.querySelectorAll(".tab[data-tab]")) {
    btn.addEventListener("click", () => {
      activeTabName = btn.dataset.tab;
      for (const b of document.querySelectorAll(".tab[data-tab]")) {
        const on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      }
      renderActiveTab();
    });
  }

  $("btn-full-page").addEventListener("click", () => openFullPage(activeTabName));
  $("footer-primary").addEventListener("click", (e) => {
    e.preventDefault();
    openFullPage(activeTabName);
  });

  async function syncPermissions() {
    hasNotifPermission = await permissionsContains({ permissions: ["notifications"] });
    grantedOrigins.clear();
    for (const p of ZC.PLATFORMS) {
      if (!p.permissionOrigin || await permissionsContains({ origins: [p.permissionOrigin] })) {
        grantedOrigins.add(p.id);
      }
    }
  }

  function startTimerTicker() {
    if (timerTick) return;
    timerTick = setInterval(() => {
      if (activeTabName !== "page" || pageCtx.kind !== "problem") return;
      const clock = document.getElementById("popup-timer-clock");
      const sub = document.getElementById("popup-timer-sub");
      if (!clock || !sub) return;
      const t = problemInfo?.timer || timersMap[pageCtx.problemKey];
      const tv = timerValues(t);
      clock.textContent = fmtTimer(tv.total);
      const statusWord = problemInfo?.state === "solved" ? "solved" : tv.running ? "running" : tv.total > 0 ? "paused" : "ready";
      sub.textContent = `Logic ${fmtTimer(tv.logic)} · code ${fmtTimer(tv.code)} · ${statusWord}`;
    }, 1000);
  }

  async function init() {
    const [tabs, stored] = await Promise.all([
      chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []),
      storageGet([SETTINGS_KEY, ZC.CONTESTS_CACHE_KEY, ZC.CONTESTS_PREFS_KEY, TIMERS_KEY, TRACKED_KEY, TRACKER_CACHE_KEY, ONLINE_CACHE_KEY])
    ]);

    activeBrowserTab = tabs?.[0] || null;
    pageCtx = detectPageContext(activeBrowserTab);
    $("page-subtitle").textContent = pageCtx.subtitle;

    settings = { ...DEFAULTS, ...(stored[SETTINGS_KEY] || {}) };
    if (stored[ZC.CONTESTS_CACHE_KEY]) contestCache = stored[ZC.CONTESTS_CACHE_KEY];
    prefs = ZC.mergePrefs(stored[ZC.CONTESTS_PREFS_KEY]);
    timersMap = stored[TIMERS_KEY] || {};
    trackedHandles = Array.isArray(stored[TRACKED_KEY]) ? stored[TRACKED_KEY] : [];
    trackerCache = stored[TRACKER_CACHE_KEY] || {};
    onlineCache = stored[ONLINE_CACHE_KEY] || null;

    await syncPermissions();

    if (pageCtx.kind === "problem" && activeBrowserTab?.id != null) {
      problemInfo = await sendTabMessage(activeBrowserTab.id, { type: "zenith-popup-get-problem" });
    }

    renderActiveTab();
    startTimerTicker();

    // Refresh contest cache in background if stale
    if (!contestCache.updatedAt || Date.now() - contestCache.updatedAt > ZC.CACHE_TTL_MS) {
      const res = await sendRuntimeMessage({ type: "zenith-contests-refresh" });
      if (res?.ok && res.cache) {
        contestCache = res.cache;
        renderActiveTab();
      }
    }

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]?.newValue) settings = { ...DEFAULTS, ...changes[SETTINGS_KEY].newValue };
      if (changes[ZC.CONTESTS_CACHE_KEY]?.newValue) contestCache = changes[ZC.CONTESTS_CACHE_KEY].newValue;
      if (changes[ZC.CONTESTS_PREFS_KEY]?.newValue) prefs = ZC.mergePrefs(changes[ZC.CONTESTS_PREFS_KEY].newValue);
      if (changes[TIMERS_KEY]?.newValue) timersMap = changes[TIMERS_KEY].newValue;
      if (changes[TRACKED_KEY]?.newValue) trackedHandles = changes[TRACKED_KEY].newValue;
      if (changes[TRACKER_CACHE_KEY]?.newValue) trackerCache = changes[TRACKER_CACHE_KEY].newValue;
      if (changes[ONLINE_CACHE_KEY]?.newValue) onlineCache = changes[ONLINE_CACHE_KEY].newValue;
      renderActiveTab();
    });
  }

  init();
})();
