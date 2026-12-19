// CF Infinity toolbar popup: chronological upcoming coding contests timeline,
// local 12h/24h time conversion, live countdowns, platform selection, Google Calendar links,
// and automatic multi-timing notifications.
(() => {
  const ZC = globalThis.ZenithContests;
  const SETTINGS_KEY = "zenith-settings";
  const $ = (id) => document.getElementById(id);

  let cache = { updatedAt: 0, contests: [], errors: {} };
  let prefs = ZC.mergePrefs(null);
  let settings = { contestReminders: true };
  let scope = "upcoming"; // "upcoming" | "live" | "reminded" | "all"
  let activeView = "timeline"; // "timeline" | "platforms" | "notifications"
  let searchQuery = "";
  let loading = false;
  let lastStructureKey = "";
  let selectedPlatform = null; // null = show all enabled platforms; or a single platform id

  const storageGet = (keys) => new Promise((resolve) => {
    try { chrome.storage.local.get(keys, (res) => resolve(res || {})); } catch { resolve({}); }
  });
  const storageSet = (obj) => new Promise((resolve) => {
    try { chrome.storage.local.set(obj, resolve); } catch { resolve(); }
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

  // Automatic notification check: platform enabled & not muted & at least one timing checked,
  // OR explicitly opted in via customReminders.
  function isContestReminded(contest) {
    if (settings.contestReminders === false) return false;
    if (!prefs.notifyTimings.length) return false;
    if (prefs.mutedContests[contest.id]) return false;
    return !!(prefs.notifyPlatforms[contest.platform] || prefs.customReminders[contest.id]);
  }

  function activeTimingsLabel() {
    if (!prefs.notifyTimings.length) return "none";
    const byMin = new Map(ZC.NOTIFY_TIMINGS.map((t) => [t.minutes, t.short]));
    return prefs.notifyTimings.map((m) => byMin.get(m) || `${m}m`).join(", ");
  }

  async function savePrefs(nextPrefs) {
    prefs = ZC.mergePrefs(nextPrefs);
    await storageSet({ [ZC.CONTESTS_PREFS_KEY]: prefs });
    sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
  }

  async function saveEnableNotifications(enabled) {
    const stored = await storageGet([SETTINGS_KEY]);
    const nextSettings = { ...(stored[SETTINGS_KEY] || {}), contestReminders: !!enabled };
    settings = { ...settings, ...nextSettings };
    await storageSet({ [SETTINGS_KEY]: nextSettings });
    sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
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
      if (next.notifyPlatforms[contest.platform]) {
        next.mutedContests[contest.id] = contest.endTimeMs;
      }
      delete next.customReminders[contest.id];
    } else {
      delete next.mutedContests[contest.id];
      if (!next.notifyPlatforms[contest.platform]) {
        next.customReminders[contest.id] = contest;
      }
    }
    await savePrefs(next);
    renderTimeline(true);
  }

  function setView(view) {
    activeView = activeView === view ? "timeline" : view;
    $("timeline").hidden = activeView !== "timeline";
    $("timeline-controls").hidden = activeView !== "timeline";
    $("platforms-panel").hidden = activeView !== "platforms";
    $("notifications-panel").hidden = activeView !== "notifications";

    $("btn-platforms").classList.toggle("active", activeView === "platforms");
    $("btn-platforms").setAttribute("aria-expanded", String(activeView === "platforms"));
    $("btn-notifications").classList.toggle("active", activeView === "notifications");
    $("btn-notifications").setAttribute("aria-expanded", String(activeView === "notifications"));

    if (activeView === "platforms") renderPlatformsPanel();
    else if (activeView === "notifications") renderNotificationsPanel();
  }

  function renderPlatformFilters() {
    const bar = $("platform-filters");
    const enabledPlatforms = ZC.PLATFORMS.filter((p) => prefs.platforms[p.id]);
    if (selectedPlatform && !prefs.platforms[selectedPlatform]) selectedPlatform = null;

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

    bar.replaceChildren(allChip, ...chips);
  }

  function renderPlatformsPanel() {
    const list = $("platforms-list");
    const rows = ZC.PLATFORMS.map((p) => {
      const label = document.createElement("label");
      label.className = "option-card";

      const left = document.createElement("span");
      left.className = "option-left";
      const dot = document.createElement("span");
      dot.className = "plat-dot";
      dot.style.background = p.color;
      const name = document.createElement("span");
      name.className = "option-title";
      name.textContent = p.name;
      left.append(dot, name);

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "toggle-switch";
      toggle.checked = !!prefs.platforms[p.id];
      toggle.addEventListener("change", async () => {
        const nextPlatforms = { ...prefs.platforms, [p.id]: toggle.checked };
        if (!Object.values(nextPlatforms).some(Boolean)) {
          toggle.checked = true;
          return;
        }
        if (selectedPlatform === p.id && !toggle.checked) selectedPlatform = null;
        await savePrefs({ ...prefs, platforms: nextPlatforms });
        renderPlatformFilters();
        renderTimeline(true);
      });

      label.append(left, toggle);
      return label;
    });
    list.replaceChildren(...rows);
  }

  function renderNotificationsPanel() {
    $("enable-notifs").checked = settings.contestReminders !== false;
    $("time-format").value = prefs.timeFormat;

    const timingRows = ZC.NOTIFY_TIMINGS.map((t) => {
      const label = document.createElement("label");
      label.className = "option-card";

      const text = document.createElement("span");
      text.className = "option-title";
      text.textContent = t.label;

      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "check-box";
      box.checked = prefs.notifyTimings.includes(t.minutes);
      box.addEventListener("change", async () => {
        const set = new Set(prefs.notifyTimings);
        if (box.checked) set.add(t.minutes);
        else set.delete(t.minutes);
        await savePrefs({ ...prefs, notifyTimings: [...set] });
        renderTimeline(true);
      });

      label.append(text, box);
      return label;
    });
    $("timing-list").replaceChildren(...timingRows);

    const platRows = ZC.PLATFORMS.map((p) => {
      const label = document.createElement("label");
      label.className = "option-card";

      const left = document.createElement("span");
      left.className = "option-left";
      const dot = document.createElement("span");
      dot.className = "plat-dot";
      dot.style.background = p.color;
      const name = document.createElement("span");
      name.className = "option-title";
      name.textContent = p.name;
      left.append(dot, name);

      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "check-box";
      box.checked = !!prefs.notifyPlatforms[p.id];
      box.addEventListener("change", async () => {
        await savePrefs({
          ...prefs,
          notifyPlatforms: { ...prefs.notifyPlatforms, [p.id]: box.checked }
        });
        renderTimeline(true);
      });

      label.append(left, box);
      return label;
    });
    $("notify-platforms-list").replaceChildren(...platRows);
  }

  function createContestCard(contest, nowMs) {
    const plat = ZC.PLATFORM_MAP[contest.platform] || { name: contest.platform, short: contest.platform, color: "#6b7280" };
    const isLive = contest.startTimeMs <= nowMs && contest.endTimeMs > nowMs;
    const reminded = isContestReminded(contest);

    const card = document.createElement("article");
    card.className = "contest-card";
    card.style.setProperty("--plat-color", plat.color);

    const top = document.createElement("div");
    top.className = "card-top";

    const badges = document.createElement("div");
    badges.className = "card-badges";
    const platBadge = document.createElement("span");
    platBadge.className = "plat-badge";
    platBadge.textContent = plat.name;
    badges.append(platBadge);

    if (contest.ratedRange) {
      const meta = document.createElement("span");
      meta.className = "meta-pill";
      meta.textContent = contest.ratedRange;
      meta.title = contest.ratedRange;
      badges.append(meta);
    }

    const countdown = document.createElement("span");
    countdown.className = "countdown";
    countdown.dataset.countdownId = contest.id;
    countdown.dataset.startMs = String(contest.startTimeMs);
    countdown.dataset.endMs = String(contest.endTimeMs);
    updateCountdownEl(countdown, nowMs);

    top.append(badges, countdown);

    const title = document.createElement("a");
    title.className = "contest-title";
    title.href = contest.url;
    title.target = "_blank";
    title.rel = "noopener";
    title.textContent = contest.name;
    title.title = contest.name;

    const bottom = document.createElement("div");
    bottom.className = "card-bottom";

    const timeEl = document.createElement("span");
    timeEl.className = "card-time";
    const dur = ZC.formatDuration(contest.durationSec);
    timeEl.textContent = isLive
      ? `Started ${formatLocalDateTime(contest.startTimeMs)} · ${dur}`
      : `${formatLocalTime(contest.startTimeMs)} · ${dur}`;
    timeEl.title = `Starts: ${formatLocalDateTime(contest.startTimeMs)}\nEnds: ${formatLocalDateTime(contest.endTimeMs)}`;

    const actions = document.createElement("div");
    actions.className = "card-actions";

    if (!isLive && contest.registerUrl && contest.registerUrl !== contest.url) {
      const reg = document.createElement("a");
      reg.className = "act-link reg";
      reg.href = contest.registerUrl;
      reg.target = "_blank";
      reg.rel = "noopener";
      reg.textContent = "Register";
      reg.title = "Open registration page";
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

    if (!isLive) {
      const bell = document.createElement("button");
      bell.type = "button";
      bell.className = `act-btn bell${reminded ? " reminded" : ""}`;
      bell.textContent = reminded ? "🔔" : "🔕";
      bell.title = settings.contestReminders === false
        ? "Notifications are disabled (open 🔔 Notifications to enable)"
        : !prefs.notifyTimings.length
          ? "No notification timing selected (open 🔔 Notifications)"
          : reminded
            ? `Auto-notify scheduled (${activeTimingsLabel()}) — click to mute this contest`
            : "Muted / platform notifications off — click to notify for this contest";
      bell.addEventListener("click", () => toggleContestMute(contest));
      actions.append(bell);
    }

    bottom.append(timeEl, actions);
    card.append(top, title, bottom);
    return card;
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
    const allContests = (cache.contests || []).filter((c) => c.endTimeMs > nowMs);

    const platformFiltered = allContests.filter((c) => {
      if (!prefs.platforms[c.platform]) return false;
      if (selectedPlatform && c.platform !== selectedPlatform) return false;
      if (q) {
        const platName = (ZC.PLATFORM_MAP[c.platform]?.name || c.platform).toLowerCase();
        if (!c.name.toLowerCase().includes(q) && !platName.includes(q)) return false;
      }
      return true;
    });

    const liveAll = platformFiltered.filter((c) => c.startTimeMs <= nowMs);
    const liveBadge = $("live-count");
    liveBadge.textContent = String(liveAll.length);
    liveBadge.hidden = liveAll.length === 0;

    let visible = platformFiltered;
    if (scope === "live") visible = liveAll;
    else if (scope === "upcoming") visible = platformFiltered.filter((c) => c.startTimeMs > nowMs);
    else if (scope === "reminded") visible = platformFiltered.filter((c) => c.startTimeMs > nowMs && isContestReminded(c));

    const structureKey = `${scope}|${prefs.timeFormat}|${settings.contestReminders}|${prefs.notifyTimings.join(",")}|${visible.map((c) => `${c.id}:${c.startTimeMs <= nowMs ? "L" : "U"}:${isContestReminded(c) ? 1 : 0}`).join(",")}`;
    if (!force && structureKey === lastStructureKey) return;
    lastStructureKey = structureKey;

    const container = $("timeline");
    if (!visible.length) {
      const box = document.createElement("div");
      box.className = "state-box";
      if (loading && !allContests.length) box.textContent = "Loading upcoming contests…";
      else if (scope === "reminded") box.textContent = "No contests scheduled for notifications. Check your 🔔 Notifications settings.";
      else if (scope === "live") box.textContent = "No live contests right now for your selected platforms.";
      else box.textContent = "No upcoming contests match the current filters.";
      container.replaceChildren(box);
      updateFooter(allContests.length, visible.length);
      return;
    }

    const groups = [];
    const liveList = visible.filter((c) => c.startTimeMs <= nowMs);
    if (liveList.length) {
      groups.push({ label: `Live Now (${liveList.length})`, live: true, items: liveList });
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
      const header = document.createElement("div");
      header.className = `day-header${g.live ? " live-header" : ""}`;
      const dot = document.createElement("span");
      dot.className = "day-dot";
      const text = document.createElement("span");
      text.textContent = g.label;
      header.append(dot, text);

      const list = document.createElement("div");
      list.className = "day-list";
      list.append(...g.items.map((c) => createContestCard(c, nowMs)));
      section.append(header, list);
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

    const errKeys = Object.keys(cache.errors || {});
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
        const direct = await ZC.fetchAllContests();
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
    detectTimezoneLabel();

    const stored = await storageGet([ZC.CONTESTS_CACHE_KEY, ZC.CONTESTS_PREFS_KEY, SETTINGS_KEY]);
    if (stored[ZC.CONTESTS_CACHE_KEY]) cache = stored[ZC.CONTESTS_CACHE_KEY];
    prefs = ZC.mergePrefs(stored[ZC.CONTESTS_PREFS_KEY]);
    if (stored[SETTINGS_KEY]) settings = { ...settings, ...stored[SETTINGS_KEY] };

    renderPlatformFilters();
    renderTimeline(true);

    // Wire header actions
    $("btn-refresh").addEventListener("click", refreshContests);
    $("btn-platforms").addEventListener("click", () => setView("platforms"));
    $("btn-notifications").addEventListener("click", () => setView("notifications"));
    $("btn-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
    for (const btn of document.querySelectorAll(".close-panel")) {
      btn.addEventListener("click", () => setView("timeline"));
    }

    // Wire notifications panel controls
    $("enable-notifs").addEventListener("change", async (e) => {
      await saveEnableNotifications(e.target.checked);
      renderTimeline(true);
    });
    $("time-format").addEventListener("change", async (e) => {
      await savePrefs({ ...prefs, timeFormat: e.target.value });
      renderTimeline(true);
    });
    $("btn-test-notif").addEventListener("click", async () => {
      const btn = $("btn-test-notif");
      const res = await sendRuntimeMessage({ type: "zenith-contests-test-notif" });
      btn.textContent = res?.ok ? "Sent!" : "Failed";
      setTimeout(() => { btn.textContent = "Test notification"; }, 1800);
    });

    // Wire search & scope tabs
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

    // Keep in sync if background refreshes or settings change while popup is open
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
        if (activeView === "notifications") renderNotificationsPanel();
        renderTimeline(true);
      }
      if (changes[SETTINGS_KEY]?.newValue) {
        settings = { ...settings, ...changes[SETTINGS_KEY].newValue };
        if (activeView === "notifications") renderNotificationsPanel();
        renderTimeline(true);
      }
    });

    setInterval(tickCountdowns, 1000);

    // Refresh if cache is absent or stale
    if (!cache.updatedAt || Date.now() - cache.updatedAt > ZC.CACHE_TTL_MS || !(cache.contests || []).length) {
      refreshContests();
    }
  }

  init();
})();
