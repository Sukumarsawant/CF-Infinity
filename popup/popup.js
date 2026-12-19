// CF Infinity toolbar popup: CF Infinity toolkit quick bar + upcoming coding contests timeline.
(() => {
  const ZC = globalThis.ZenithContests;
  const SETTINGS_KEY = "zenith-settings";
  const PENDING_PERM_KEY = "zenith-pending-perm";
  const $ = (id) => document.getElementById(id);

  let cache = { updatedAt: 0, contests: [], errors: {} };
  let prefs = ZC.mergePrefs(null);
  let settings = { darkMode: false, contestReminders: false };
  let scope = "upcoming"; // "upcoming" | "live" | "all"
  let activeView = "timeline"; // "timeline" | "platforms" | "alerts"
  let selectedPlatform = null; // null = all enabled platforms, or single platform id
  let searchQuery = "";
  let loading = false;
  let lastStructureKey = "";
  const grantedOrigins = new Set();
  let hasNotifPermission = false;

  const storageGet = (keys) => new Promise((resolve) => {
    try { chrome.storage.local.get(keys, (res) => resolve(res || {})); } catch { resolve({}); }
  });
  const storageSet = (obj) => new Promise((resolve) => {
    try { chrome.storage.local.set(obj, resolve); } catch { resolve(); }
  });
  const storageRemove = (key) => new Promise((resolve) => {
    try { chrome.storage.local.remove(key, resolve); } catch { resolve(); }
  });

  function sendRuntimeMessage(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function permissionsContains(query) {
    return new Promise((resolve) => {
      try {
        if (!chrome.permissions?.contains) { resolve(false); return; }
        chrome.permissions.contains(query, (ok) => resolve(!!ok));
      } catch {
        resolve(false);
      }
    });
  }

  function permissionsRequest(query) {
    return new Promise((resolve) => {
      try {
        if (!chrome.permissions?.request) { resolve(false); return; }
        chrome.permissions.request(query, (ok) => resolve(!!ok));
      } catch {
        resolve(false);
      }
    });
  }

  async function syncPermissionState() {
    hasNotifPermission = await permissionsContains({ permissions: ["notifications"] });
    grantedOrigins.clear();
    for (const p of ZC.PLATFORMS) {
      if (!p.permissionOrigin || await permissionsContains({ origins: [p.permissionOrigin] })) {
        grantedOrigins.add(p.id);
      }
    }
  }

  function detectTimezoneLabel() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(Date.now());
      const abbr = parts.find((p) => p.type === "timeZoneName")?.value || "";
      const pill = $("tz-pill");
      pill.textContent = abbr || tz || "Local time";
      pill.title = tz ? `Local timezone: ${tz}${abbr ? ` (${abbr})` : ""}` : "Local browser timezone";
    } catch { /* ignore */ }
  }

  function isHour12() {
    return prefs.timeFormat !== "24h";
  }

  function formatLocalTime(ms) {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: isHour12()
    }).format(ms);
  }

  function formatLocalDateTime(ms) {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: isHour12()
    }).format(ms);
  }

  function localDayKey(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function formatDayHeader(ms, nowMs) {
    const key = localDayKey(ms);
    if (key === localDayKey(nowMs)) return "Today";
    if (key === localDayKey(nowMs + 86400_000)) return "Tomorrow";
    return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(ms);
  }

  function alertsActive() {
    return settings.contestReminders === true && hasNotifPermission;
  }

  function isContestAlerted(contest) {
    if (!alertsActive()) return false;
    if (!prefs.notifyTimings.length) return false;
    if (prefs.mutedContests[contest.id]) return false;
    return !!(prefs.notifyPlatforms[contest.platform] || prefs.customReminders[contest.id]);
  }

  async function savePrefs(nextPrefs) {
    prefs = ZC.mergePrefs(nextPrefs);
    await storageSet({ [ZC.CONTESTS_PREFS_KEY]: prefs });
    sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
  }

  async function updateSettings(patch) {
    const stored = await storageGet([SETTINGS_KEY]);
    const next = { ...(stored[SETTINGS_KEY] || {}), ...patch };
    settings = { ...settings, ...next };
    await storageSet({ [SETTINGS_KEY]: next });
  }

  function renderToolkitBar() {
    const darkBtn = $("btn-dark");
    darkBtn.classList.toggle("active", !!settings.darkMode);
    darkBtn.textContent = settings.darkMode ? "☀ Dark mode" : "☾ Dark mode";

    const alertsBtn = $("btn-alerts");
    const on = alertsActive();
    alertsBtn.classList.toggle("on", on);
    alertsBtn.textContent = on ? "Alerts: On" : "Alerts";
  }

  async function toggleContestMute(contest) {
    const next = {
      ...prefs,
      mutedContests: { ...prefs.mutedContests },
      customReminders: { ...prefs.customReminders }
    };
    const currentlyActive = !next.mutedContests[contest.id]
      && !!(next.notifyPlatforms[contest.platform] || next.customReminders[contest.id]);

    if (currentlyActive) {
      if (next.notifyPlatforms[contest.platform]) next.mutedContests[contest.id] = contest.endTimeMs;
      delete next.customReminders[contest.id];
    } else {
      delete next.mutedContests[contest.id];
      if (!next.notifyPlatforms[contest.platform]) next.customReminders[contest.id] = contest;
    }
    await savePrefs(next);
    renderTimeline(true);
  }

  function setView(view) {
    activeView = activeView === view ? "timeline" : view;
    $("contests-head").hidden = activeView !== "timeline";
    $("timeline-controls").hidden = activeView !== "timeline";
    $("timeline").hidden = activeView !== "timeline";
    $("platforms-panel").hidden = activeView !== "platforms";
    $("alerts-panel").hidden = activeView !== "alerts";

    $("btn-platforms").classList.toggle("active", activeView === "platforms");
    $("btn-platforms").setAttribute("aria-expanded", String(activeView === "platforms"));
    $("btn-alerts").classList.toggle("active", activeView === "alerts");
    $("btn-alerts").setAttribute("aria-expanded", String(activeView === "alerts"));

    if (activeView === "platforms") renderPlatformsPanel();
    else if (activeView === "alerts") renderAlertsPanel();
  }

  function renderPlatformFilters() {
    const bar = $("platform-filters");
    const enabledPlatforms = ZC.PLATFORMS.filter((p) => prefs.platforms[p.id] && grantedOrigins.has(p.id));
    if (selectedPlatform && !enabledPlatforms.some((p) => p.id === selectedPlatform)) selectedPlatform = null;

    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = `plat-chip${selectedPlatform === null ? " active" : ""}`;
    allChip.textContent = "All";
    allChip.title = "Show all enabled platforms";
    allChip.addEventListener("click", () => {
      selectedPlatform = null;
      renderPlatformFilters();
      renderTimeline(true);
    });

    const chips = enabledPlatforms.map((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = selectedPlatform === p.id;
      btn.className = `plat-chip${isSelected ? " active" : ""}`;
      btn.style.setProperty("--plat-color", p.color);
      btn.title = cache.errors?.[p.id]
        ? `${p.name} (${cache.errors[p.id]})`
        : isSelected ? `Showing only ${p.name} — click to show all` : `Show only ${p.name}`;

      const dot = document.createElement("span");
      dot.className = "plat-dot";
      const label = document.createElement("span");
      label.textContent = p.name;
      btn.append(dot, label);

      if (cache.errors?.[p.id]) {
        const err = document.createElement("span");
        err.className = "plat-err";
        err.textContent = "!";
        btn.append(err);
      }

      btn.addEventListener("click", () => {
        selectedPlatform = selectedPlatform === p.id ? null : p.id;
        renderPlatformFilters();
        renderTimeline(true);
      });
      return btn;
    });

    const addMore = document.createElement("button");
    addMore.type = "button";
    addMore.className = "plat-chip add-more";
    addMore.textContent = "+ Add sites";
    addMore.title = "Enable CodeChef, LeetCode, AtCoder, and more";
    addMore.addEventListener("click", () => setView("platforms"));

    bar.replaceChildren(allChip, ...chips, addMore);
  }

  function renderPlatformsPanel() {
    const list = $("platforms-list");
    const rows = ZC.PLATFORMS.map((p) => {
      const row = document.createElement("label");
      row.className = "card-row";

      const info = document.createElement("span");
      const head = document.createElement("span");
      head.className = "row-head-inline";
      const dot = document.createElement("span");
      dot.className = "plat-dot";
      dot.style.background = p.color;
      const title = document.createElement("strong");
      title.textContent = p.name;
      head.append(dot, title);

      const sub = document.createElement("small");
      const granted = grantedOrigins.has(p.id);
      sub.textContent = !p.permissionOrigin
        ? "Included by default"
        : granted ? "Schedule permission granted" : "Asks permission for this site when turned on";
      info.append(head, sub);

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "toggle-switch";
      toggle.checked = !!prefs.platforms[p.id] && granted;
      toggle.addEventListener("change", async () => {
        if (toggle.checked) {
          if (p.permissionOrigin && !(await permissionsContains({ origins: [p.permissionOrigin] }))) {
            await storageSet({ [PENDING_PERM_KEY]: { type: "platform", platformId: p.id, at: Date.now() } });
            const ok = await permissionsRequest({ origins: [p.permissionOrigin] });
            await storageRemove(PENDING_PERM_KEY);
            if (!ok) {
              toggle.checked = false;
              return;
            }
            grantedOrigins.add(p.id);
          }
          await savePrefs({
            ...prefs,
            platforms: { ...prefs.platforms, [p.id]: true },
            notifyPlatforms: { ...prefs.notifyPlatforms, [p.id]: true }
          });
          sub.textContent = p.permissionOrigin ? "Schedule permission granted" : "Included by default";
          renderPlatformFilters();
          refreshContests();
        } else {
          const nextPlatforms = { ...prefs.platforms, [p.id]: false };
          if (!ZC.PLATFORMS.some((item) => nextPlatforms[item.id] && grantedOrigins.has(item.id))) {
            toggle.checked = true;
            return;
          }
          if (selectedPlatform === p.id) selectedPlatform = null;
          await savePrefs({ ...prefs, platforms: nextPlatforms });
          renderPlatformFilters();
          renderTimeline(true);
        }
      });

      row.append(info, toggle);
      return row;
    });
    list.replaceChildren(...rows);
  }

  function renderAlertsPanel() {
    $("enable-notifs").checked = alertsActive();
    $("time-format").value = prefs.timeFormat;
    $("perm-msg").hidden = true;

    const timingChips = ZC.NOTIFY_TIMINGS.map((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = prefs.notifyTimings.includes(t.minutes);
      btn.className = `choice-chip${active ? " selected" : ""}`;
      btn.textContent = t.label;
      btn.addEventListener("click", async () => {
        const set = new Set(prefs.notifyTimings);
        if (set.has(t.minutes)) set.delete(t.minutes);
        else set.add(t.minutes);
        await savePrefs({ ...prefs, notifyTimings: [...set] });
        renderAlertsPanel();
        renderTimeline(true);
      });
      return btn;
    });
    $("timing-chips").replaceChildren(...timingChips);

    const enabledPlatforms = ZC.PLATFORMS.filter((p) => prefs.platforms[p.id] && grantedOrigins.has(p.id));
    const platChips = enabledPlatforms.map((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = !!prefs.notifyPlatforms[p.id];
      btn.className = `choice-chip${active ? " selected" : ""}`;
      const dot = document.createElement("span");
      dot.className = "plat-dot";
      dot.style.background = p.color;
      const text = document.createElement("span");
      text.textContent = p.name;
      btn.append(dot, text);
      btn.addEventListener("click", async () => {
        await savePrefs({
          ...prefs,
          notifyPlatforms: { ...prefs.notifyPlatforms, [p.id]: !prefs.notifyPlatforms[p.id] }
        });
        renderAlertsPanel();
        renderTimeline(true);
      });
      return btn;
    });
    $("notify-platform-chips").replaceChildren(...platChips);
    $("notify-hint").textContent = enabledPlatforms.length === 1
      ? "Enable more sites in Platforms to get alerts for them too."
      : "";
  }

  function createContestRow(contest, nowMs) {
    const plat = ZC.PLATFORM_MAP[contest.platform] || { name: contest.platform, color: "#6b7280" };
    const isLive = contest.startTimeMs <= nowMs && contest.endTimeMs > nowMs;
    const alerted = isContestAlerted(contest);

    const row = document.createElement("article");
    row.className = "contest-row";

    const top = document.createElement("div");
    top.className = "row-top";

    const left = document.createElement("div");
    left.className = "row-meta-left";

    const platTag = document.createElement("span");
    platTag.className = "plat-tag";
    platTag.style.setProperty("--plat-color", plat.color);
    const dot = document.createElement("span");
    dot.className = "plat-dot";
    dot.style.background = plat.color;
    const platName = document.createElement("span");
    platName.textContent = plat.name;
    platTag.append(dot, platName);
    left.append(platTag);

    if (contest.ratedRange) {
      const range = document.createElement("span");
      range.className = "range-tag";
      range.textContent = contest.ratedRange;
      range.title = contest.ratedRange;
      left.append(range);
    }

    const countdown = document.createElement("span");
    countdown.className = "countdown";
    countdown.dataset.countdownId = contest.id;
    countdown.dataset.startMs = String(contest.startTimeMs);
    countdown.dataset.endMs = String(contest.endTimeMs);
    updateCountdownEl(countdown, nowMs);
    top.append(left, countdown);

    const title = document.createElement("a");
    title.className = "contest-title";
    title.href = contest.url;
    title.target = "_blank";
    title.rel = "noopener";
    title.textContent = contest.name;

    const bottom = document.createElement("div");
    bottom.className = "row-bottom";

    const timeEl = document.createElement("span");
    const dur = ZC.formatDuration(contest.durationSec);
    timeEl.textContent = isLive
      ? `Started ${formatLocalDateTime(contest.startTimeMs)} · ${dur}`
      : `${formatLocalTime(contest.startTimeMs)} · ${dur}`;
    timeEl.title = `Starts: ${formatLocalDateTime(contest.startTimeMs)}\nEnds: ${formatLocalDateTime(contest.endTimeMs)}`;

    const actions = document.createElement("div");
    actions.className = "row-actions";

    if (!isLive && contest.registerUrl && contest.registerUrl !== contest.url) {
      const reg = document.createElement("a");
      reg.className = "act-link reg";
      reg.href = contest.registerUrl;
      reg.target = "_blank";
      reg.rel = "noopener";
      reg.textContent = "Register";
      actions.append(reg);
    }

    const cal = document.createElement("a");
    cal.className = "act-link";
    cal.href = ZC.googleCalendarUrl(contest);
    cal.target = "_blank";
    cal.rel = "noopener";
    cal.textContent = "+ Cal";
    cal.title = "Add to Google Calendar";
    actions.append(cal);

    if (!isLive && alertsActive()) {
      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = `act-btn${alerted ? " on" : ""}`;
      muteBtn.textContent = alerted ? "Alert on" : "Muted";
      muteBtn.title = alerted ? "Automatic alert scheduled — click to mute" : "Click to alert for this contest";
      muteBtn.addEventListener("click", () => toggleContestMute(contest));
      actions.append(muteBtn);
    }

    bottom.append(timeEl, actions);
    row.append(top, title, bottom);
    return row;
  }

  function updateCountdownEl(el, nowMs) {
    const startMs = Number(el.dataset.startMs);
    const endMs = Number(el.dataset.endMs);
    if (startMs <= nowMs && endMs > nowMs) {
      el.textContent = `LIVE · ends ${ZC.formatCountdown(endMs, nowMs)}`;
      el.className = "countdown live";
      return "live";
    }
    const diff = startMs - nowMs;
    el.textContent = `in ${ZC.formatCountdown(startMs, nowMs)}`;
    el.className = `countdown${diff <= 3600_000 ? " soon" : ""}`;
    return diff > 0 ? "upcoming" : "ended";
  }

  function renderTimeline(force = false) {
    const nowMs = Date.now();
    const q = searchQuery.trim().toLowerCase();
    const allContests = (cache.contests || []).filter((c) => {
      if (c.endTimeMs <= nowMs) return false;
      return prefs.platforms[c.platform] && grantedOrigins.has(c.platform);
    });

    const filtered = allContests.filter((c) => {
      if (selectedPlatform && c.platform !== selectedPlatform) return false;
      if (q) {
        const platName = (ZC.PLATFORM_MAP[c.platform]?.name || c.platform).toLowerCase();
        if (!c.name.toLowerCase().includes(q) && !platName.includes(q)) return false;
      }
      return true;
    });

    const liveAll = filtered.filter((c) => c.startTimeMs <= nowMs);
    const liveBadge = $("live-count");
    liveBadge.textContent = String(liveAll.length);
    liveBadge.hidden = liveAll.length === 0;

    let visible = filtered;
    if (scope === "live") visible = liveAll;
    else if (scope === "upcoming") visible = filtered.filter((c) => c.startTimeMs > nowMs);

    const structureKey = `${scope}|${prefs.timeFormat}|${alertsActive()}|${prefs.notifyTimings.join(",")}|${visible.map((c) => `${c.id}:${c.startTimeMs <= nowMs ? "L" : "U"}:${isContestAlerted(c) ? 1 : 0}`).join(",")}`;
    if (!force && structureKey === lastStructureKey) return;
    lastStructureKey = structureKey;

    const container = $("timeline");
    if (!visible.length) {
      const box = document.createElement("div");
      box.className = "state-box";
      box.textContent = loading && !allContests.length
        ? "Loading contests…"
        : scope === "live"
          ? "No live contests right now."
          : "No upcoming contests match your filters.";
      container.replaceChildren(box);
      updateFooter(allContests.length, visible.length);
      return;
    }

    const groups = [];
    const liveList = visible.filter((c) => c.startTimeMs <= nowMs);
    if (liveList.length) {
      groups.push({ label: `Live now (${liveList.length})`, live: true, items: liveList });
    }

    const upcomingList = visible.filter((c) => c.startTimeMs > nowMs);
    const byDay = new Map();
    for (const c of upcomingList) {
      const key = localDayKey(c.startTimeMs);
      if (!byDay.has(key)) byDay.set(key, { label: formatDayHeader(c.startTimeMs, nowMs), live: false, items: [] });
      byDay.get(key).items.push(c);
    }
    groups.push(...byDay.values());

    const nodes = groups.map((g) => {
      const section = document.createElement("section");
      section.className = "day-group";

      const label = document.createElement("div");
      label.className = `day-label${g.live ? " live-label" : ""}`;
      label.textContent = g.label;

      const list = document.createElement("div");
      list.className = "contest-list";
      list.append(...g.items.map((c) => createContestRow(c, nowMs)));
      section.append(label, list);
      return section;
    });

    container.replaceChildren(...nodes);
    updateFooter(allContests.length, visible.length);
  }

  function updateFooter(totalCount, shownCount) {
    const status = $("status-text");
    if (loading) {
      status.textContent = "Refreshing contests…";
    } else if (cache.updatedAt) {
      const mins = Math.max(0, Math.round((Date.now() - cache.updatedAt) / 60_000));
      const ago = mins < 1 ? "just now" : `${mins}m ago`;
      status.textContent = `${shownCount} of ${totalCount} contests · updated ${ago}`;
    } else {
      status.textContent = "Not loaded yet";
    }

    const errKeys = Object.keys(cache.errors || {}).filter((k) => prefs.platforms[k] && grantedOrigins.has(k));
    const errEl = $("error-note");
    if (errKeys.length) {
      const names = errKeys.map((k) => ZC.PLATFORM_MAP[k]?.short || k).join(", ");
      errEl.textContent = `Unavailable: ${names}`;
      errEl.title = errKeys.map((k) => `${ZC.PLATFORM_MAP[k]?.name || k}: ${cache.errors[k]}`).join("\n");
      errEl.hidden = false;
    } else {
      errEl.hidden = true;
    }
  }

  async function refreshContests() {
    if (loading) return;
    loading = true;
    $("btn-refresh").classList.add("spinning");
    updateFooter((cache.contests || []).length, 0);

    try {
      const res = await sendRuntimeMessage({ type: "zenith-contests-refresh" });
      if (res?.ok && res.cache) {
        cache = res.cache;
      } else {
        const targetIds = ZC.PLATFORMS
          .filter((p) => prefs.platforms[p.id] && grantedOrigins.has(p.id))
          .map((p) => p.id);
        const direct = await ZC.fetchAllContests(targetIds);
        cache = direct;
        await storageSet({ [ZC.CONTESTS_CACHE_KEY]: direct });
        sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
      }
    } finally {
      loading = false;
      $("btn-refresh").classList.remove("spinning");
      renderPlatformFilters();
      renderTimeline(true);
    }
  }

  function tickCountdowns() {
    const nowMs = Date.now();
    let needsRerender = false;
    for (const el of document.querySelectorAll("[data-countdown-id]")) {
      const prevLive = el.classList.contains("live");
      const state = updateCountdownEl(el, nowMs);
      if ((state === "live" && !prevLive) || state === "ended") needsRerender = true;
    }
    if (needsRerender) renderTimeline(true);
  }

  async function init() {
    $("version").textContent = `v${chrome.runtime.getManifest().version}`;
    detectTimezoneLabel();

    const stored = await storageGet([ZC.CONTESTS_CACHE_KEY, ZC.CONTESTS_PREFS_KEY, SETTINGS_KEY]);
    if (stored[ZC.CONTESTS_CACHE_KEY]) cache = stored[ZC.CONTESTS_CACHE_KEY];
    prefs = ZC.mergePrefs(stored[ZC.CONTESTS_PREFS_KEY]);
    if (stored[SETTINGS_KEY]) settings = { ...settings, ...stored[SETTINGS_KEY] };

    await syncPermissionState();
    renderToolkitBar();
    renderPlatformFilters();
    renderTimeline(true);

    // Header & toolkit bar
    $("btn-full-page").addEventListener("click", () => chrome.runtime.openOptionsPage());
    $("btn-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
    $("btn-friends").addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("tracker/tracker.html") });
    });
    $("btn-dark").addEventListener("click", async () => {
      await updateSettings({ darkMode: !settings.darkMode });
      renderToolkitBar();
    });

    // Contests controls
    $("btn-refresh").addEventListener("click", refreshContests);
    $("btn-platforms").addEventListener("click", () => setView("platforms"));
    $("btn-alerts").addEventListener("click", () => setView("alerts"));
    for (const btn of document.querySelectorAll(".close-panel")) {
      btn.addEventListener("click", () => setView("timeline"));
    }

    // Alerts panel controls
    $("enable-notifs").addEventListener("change", async (e) => {
      const msgEl = $("perm-msg");
      msgEl.hidden = true;
      if (e.target.checked) {
        if (!hasNotifPermission) {
          await storageSet({ [PENDING_PERM_KEY]: { type: "notifications", at: Date.now() } });
          const granted = await permissionsRequest({ permissions: ["notifications"] });
          await storageRemove(PENDING_PERM_KEY);
          if (!granted) {
            e.target.checked = false;
            msgEl.textContent = "Notification permission was not granted.";
            msgEl.hidden = false;
            return;
          }
          hasNotifPermission = true;
        }
        await updateSettings({ contestReminders: true });
      } else {
        await updateSettings({ contestReminders: false });
      }
      sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
      renderToolkitBar();
      renderTimeline(true);
    });

    $("time-format").addEventListener("change", async (e) => {
      await savePrefs({ ...prefs, timeFormat: e.target.value });
      renderTimeline(true);
    });

    $("btn-test-notif").addEventListener("click", async () => {
      const btn = $("btn-test-notif");
      const msgEl = $("perm-msg");
      msgEl.hidden = true;
      if (!hasNotifPermission) {
        msgEl.textContent = "Turn on Browser notifications first.";
        msgEl.hidden = false;
        return;
      }
      const res = await sendRuntimeMessage({ type: "zenith-contests-test-notif" });
      btn.textContent = res?.ok ? "Sent" : "Failed";
      setTimeout(() => { btn.textContent = "Send test"; }, 1800);
    });

    // Search & scope tabs
    $("search").addEventListener("input", (e) => {
      searchQuery = e.target.value;
      renderTimeline(true);
    });
    for (const btn of document.querySelectorAll(".scope-btn")) {
      btn.addEventListener("click", () => {
        scope = btn.dataset.scope;
        for (const b of document.querySelectorAll(".scope-btn")) b.classList.toggle("active", b === btn);
        renderTimeline(true);
      });
    }

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[ZC.CONTESTS_CACHE_KEY]?.newValue) {
        cache = changes[ZC.CONTESTS_CACHE_KEY].newValue;
        renderPlatformFilters();
        renderTimeline(true);
      }
      if (changes[ZC.CONTESTS_PREFS_KEY]?.newValue) {
        prefs = ZC.mergePrefs(changes[ZC.CONTESTS_PREFS_KEY].newValue);
        renderPlatformFilters();
        if (activeView === "platforms") renderPlatformsPanel();
        if (activeView === "alerts") renderAlertsPanel();
        renderTimeline(true);
      }
      if (changes[SETTINGS_KEY]?.newValue) {
        settings = { ...settings, ...changes[SETTINGS_KEY].newValue };
        renderToolkitBar();
        if (activeView === "alerts") renderAlertsPanel();
        renderTimeline(true);
      }
    });

    setInterval(tickCountdowns, 1000);

    // Refresh if cache is missing, stale, or missing any newly enabled platform.
    const enabledPermitted = ZC.PLATFORMS.filter((p) => prefs.platforms[p.id] && grantedOrigins.has(p.id));
    const cachedPlatforms = new Set((cache.contests || []).map((c) => c.platform));
    const missingEnabled = enabledPermitted.some((p) => !cachedPlatforms.has(p.id));
    if (!cache.updatedAt || Date.now() - cache.updatedAt > ZC.CACHE_TTL_MS || missingEnabled) {
      refreshContests();
    }
  }

  init();
})();
