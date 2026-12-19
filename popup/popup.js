// CF Infinity toolbar popup: chronological upcoming coding contests timeline,
// local time conversion, live countdowns, platform filters, Google Calendar links, and reminders.
(() => {
  const ZC = globalThis.ZenithContests;
  const SETTINGS_KEY = "zenith-settings";
  const $ = (id) => document.getElementById(id);

  let cache = { updatedAt: 0, contests: [], errors: {} };
  let prefs = ZC.mergePrefs(null);
  let settings = { contestReminders: true };
  let scope = "upcoming"; // "upcoming" | "live" | "reminded" | "all"
  let searchQuery = "";
  let loading = false;
  let lastStructureKey = "";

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

  function hour12Option() {
    if (prefs.timeFormat === "12h") return true;
    if (prefs.timeFormat === "24h") return false;
    return undefined;
  }

  function formatLocalTime(ms) {
    const opts = { hour: "numeric", minute: "2-digit" };
    const h12 = hour12Option();
    if (h12 !== undefined) opts.hour12 = h12;
    return new Intl.DateTimeFormat(undefined, opts).format(ms);
  }

  function formatLocalDateTime(ms) {
    const opts = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
    const h12 = hour12Option();
    if (h12 !== undefined) opts.hour12 = h12;
    return new Intl.DateTimeFormat(undefined, opts).format(ms);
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

  function isContestReminded(contest) {
    const r = prefs.reminders[contest.id];
    if (r) return !r.muted;
    return false;
  }

  function reminderLeadOf(contest) {
    const r = prefs.reminders[contest.id];
    return Number(r?.leadMinutes) > 0 ? Number(r.leadMinutes) : prefs.leadMinutes;
  }

  async function savePrefs(nextPrefs) {
    prefs = ZC.mergePrefs(nextPrefs);
    await storageSet({ [ZC.CONTESTS_PREFS_KEY]: prefs });
    sendRuntimeMessage({ type: "zenith-contests-sync-alarms" });
  }

  async function toggleReminder(contest) {
    const next = { ...prefs, reminders: { ...prefs.reminders } };
    const existing = next.reminders[contest.id];
    const isAuto = next.autoRemind.includes(contest.platform);
    if (existing && !existing.muted) {
      if (isAuto) next.reminders[contest.id] = { ...existing, muted: true };
      else delete next.reminders[contest.id];
    } else {
      next.reminders[contest.id] = {
        id: contest.id,
        name: contest.name,
        platform: contest.platform,
        url: contest.url,
        registerUrl: contest.registerUrl,
        startTimeMs: contest.startTimeMs,
        endTimeMs: contest.endTimeMs,
        leadMinutes: prefs.leadMinutes,
        muted: false
      };
    }
    await savePrefs(next);
    renderTimeline(true);
  }

  function renderPlatformFilters() {
    const bar = $("platform-filters");
    const allEnabled = ZC.PLATFORMS.every((p) => prefs.platforms[p.id]);
    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = `plat-chip${allEnabled ? " active" : ""}`;
    allChip.textContent = "All";
    allChip.title = allEnabled ? "All platforms shown" : "Show all platforms";
    allChip.addEventListener("click", async () => {
      const platforms = Object.fromEntries(ZC.PLATFORMS.map((p) => [p.id, true]));
      await savePrefs({ ...prefs, platforms });
      renderPlatformFilters();
      renderTimeline(true);
    });

    const chips = ZC.PLATFORMS.map((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `plat-chip${prefs.platforms[p.id] ? " active" : ""}`;
      btn.style.setProperty("--plat-color", p.color);
      btn.title = cache.errors?.[p.id] ? `${p.name} (${cache.errors[p.id]})` : `Toggle ${p.name}`;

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

      btn.addEventListener("click", async () => {
        const nextPlatforms = { ...prefs.platforms, [p.id]: !prefs.platforms[p.id] };
        // If user clicks off the only enabled platform, switch back to All.
        if (!Object.values(nextPlatforms).some(Boolean)) {
          for (const item of ZC.PLATFORMS) nextPlatforms[item.id] = true;
        }
        await savePrefs({ ...prefs, platforms: nextPlatforms });
        renderPlatformFilters();
        renderTimeline(true);
      });
      return btn;
    });

    bar.replaceChildren(allChip, ...chips);
  }

  function renderPrefsDrawer() {
    $("lead-select").value = String(prefs.leadMinutes);
    $("time-format").value = prefs.timeFormat;
    $("notify-start").checked = !!prefs.notifyAtStart;
    $("notif-paused").hidden = settings.contestReminders !== false;

    const autoSet = new Set(prefs.autoRemind);
    const chips = ZC.PLATFORMS.map((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `plat-chip${autoSet.has(p.id) ? " active" : ""}`;
      btn.style.setProperty("--plat-color", p.color);
      const dot = document.createElement("span");
      dot.className = "plat-dot";
      const label = document.createElement("span");
      label.textContent = p.short;
      btn.title = `Auto-remind before ${p.name} contests`;
      btn.append(dot, label);
      btn.addEventListener("click", async () => {
        const nextSet = new Set(prefs.autoRemind);
        if (nextSet.has(p.id)) nextSet.delete(p.id);
        else nextSet.add(p.id);
        await savePrefs({ ...prefs, autoRemind: [...nextSet] });
        renderPrefsDrawer();
        renderTimeline(true);
      });
      return btn;
    });
    $("auto-platforms").replaceChildren(...chips);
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
      const lead = reminderLeadOf(contest);
      bell.textContent = reminded ? `🔔 ${lead}m` : "🔔";
      bell.title = reminded
        ? `Reminder set (${lead} min before start) — click to remove`
        : `Remind me ${prefs.leadMinutes} min before start`;
      bell.addEventListener("click", () => toggleReminder(contest));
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
    else if (scope === "reminded") visible = platformFiltered.filter((c) => isContestReminded(c));

    const structureKey = `${scope}|${prefs.timeFormat}|${visible.map((c) => `${c.id}:${c.startTimeMs <= nowMs ? "L" : "U"}:${isContestReminded(c) ? 1 : 0}:${reminderLeadOf(c)}`).join(",")}`;
    if (!force && structureKey === lastStructureKey) return;
    lastStructureKey = structureKey;

    const container = $("timeline");
    if (!visible.length) {
      const box = document.createElement("div");
      box.className = "state-box";
      if (loading && !allContests.length) box.textContent = "Loading upcoming contests…";
      else if (scope === "reminded") box.textContent = "No reminded contests yet. Click 🔔 on any upcoming contest to get notified.";
      else if (scope === "live") box.textContent = "No live contests right now for your selected filters.";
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
    renderPrefsDrawer();
    renderTimeline(true);

    // Wire header actions
    $("btn-refresh").addEventListener("click", refreshContests);
    $("btn-remind-prefs").addEventListener("click", () => {
      const drawer = $("prefs-drawer");
      const open = drawer.hidden;
      drawer.hidden = !open;
      $("btn-remind-prefs").classList.toggle("active", open);
      $("btn-remind-prefs").setAttribute("aria-expanded", String(open));
    });
    $("btn-tracker").addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("tracker/tracker.html") });
    });
    const openSettings = (e) => {
      e?.preventDefault();
      chrome.runtime.openOptionsPage();
    };
    $("btn-settings").addEventListener("click", openSettings);
    $("open-settings-link").addEventListener("click", openSettings);

    // Wire reminder preferences
    $("lead-select").addEventListener("change", async (e) => {
      await savePrefs({ ...prefs, leadMinutes: Number(e.target.value) });
      renderTimeline(true);
    });
    $("time-format").addEventListener("change", async (e) => {
      await savePrefs({ ...prefs, timeFormat: e.target.value });
      renderTimeline(true);
    });
    $("notify-start").addEventListener("change", async (e) => {
      await savePrefs({ ...prefs, notifyAtStart: e.target.checked });
    });
    $("btn-test-notif").addEventListener("click", async () => {
      const btn = $("btn-test-notif");
      const res = await sendRuntimeMessage({ type: "zenith-contests-test-notif" });
      btn.textContent = res?.ok ? "Sent!" : "Failed";
      setTimeout(() => { btn.textContent = "Test"; }, 1800);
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
        renderPrefsDrawer();
        renderTimeline(true);
      }
      if (changes[SETTINGS_KEY]?.newValue) {
        settings = { ...settings, ...changes[SETTINGS_KEY].newValue };
        renderPrefsDrawer();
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
