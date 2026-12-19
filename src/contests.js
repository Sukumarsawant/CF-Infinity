// Shared contest fetching, parsing, formatting, and Google Calendar link helpers for CF Infinity.
// Works in Chrome MV3 service workers, Firefox MV3 background scripts, popup pages, and Node tests.
((root) => {
  const PLATFORMS = [
    { id: "codeforces", name: "Codeforces", short: "CF", color: "#1f8acb", home: "https://codeforces.com/contests", permissionOrigin: null },
    { id: "codechef", name: "CodeChef", short: "CC", color: "#8c5a32", home: "https://www.codechef.com/contests", permissionOrigin: "https://www.codechef.com/api/list/contests/*" },
    { id: "leetcode", name: "LeetCode", short: "LC", color: "#e59400", home: "https://leetcode.com/contest/", permissionOrigin: "https://leetcode.com/graphql*" },
    { id: "atcoder", name: "AtCoder", short: "AC", color: "#3b4252", home: "https://atcoder.jp/contests/", permissionOrigin: "https://atcoder.jp/contests/*" },
    { id: "hackerearth", name: "HackerEarth", short: "HE", color: "#3e4b8a", home: "https://www.hackerearth.com/challenges/", permissionOrigin: "https://www.hackerearth.com/chrome-extension/events/*" },
    { id: "hackerrank", name: "HackerRank", short: "HR", color: "#0ea854", home: "https://www.hackerrank.com/contests", permissionOrigin: "https://www.hackerrank.com/rest/contests/*" },
    { id: "geeksforgeeks", name: "GeeksforGeeks", short: "GFG", color: "#2f8d46", home: "https://practice.geeksforgeeks.org/events", permissionOrigin: "https://practiceapi.geeksforgeeks.org/api/vr/events/*" }
  ];

  const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));
  const CONTESTS_CACHE_KEY = "zenith-contests-cache";
  const CONTESTS_PREFS_KEY = "zenith-contests-prefs";
  const CACHE_TTL_MS = 15 * 60_000;
  const FETCH_TIMEOUT_MS = 10_000;

  const NOTIFY_TIMINGS = [
    { minutes: 15, label: "15 minutes before", short: "15m" },
    { minutes: 30, label: "30 minutes before", short: "30m" },
    { minutes: 60, label: "1 hour before", short: "1h" },
    { minutes: 1440, label: "1 day before", short: "1d" },
    { minutes: 0, label: "When contest starts", short: "Start" }
  ];

  const DEFAULT_PREFS = {
    platforms: Object.fromEntries(PLATFORMS.map((p) => [p.id, p.id === "codeforces"])),
    notifyPlatforms: Object.fromEntries(PLATFORMS.map((p) => [p.id, p.id === "codeforces"])),
    notifyTimings: [15],
    mutedContests: {},
    customReminders: {},
    timeFormat: "12h"
  };

  function mergePrefs(saved) {
    const src = saved && typeof saved === "object" ? saved : {};
    const validTimings = new Set(NOTIFY_TIMINGS.map((t) => t.minutes));
    let notifyTimings = Array.isArray(src.notifyTimings)
      ? [...new Set(src.notifyTimings.map(Number).filter((m) => validTimings.has(m)))]
      : null;
    if (!notifyTimings) {
      notifyTimings = [...DEFAULT_PREFS.notifyTimings];
    }
    notifyTimings.sort((a, b) => b - a);
    return {
      platforms: { ...DEFAULT_PREFS.platforms, ...(src.platforms || {}) },
      notifyPlatforms: { ...DEFAULT_PREFS.notifyPlatforms, ...(src.notifyPlatforms || {}) },
      notifyTimings,
      mutedContests: src.mutedContests && typeof src.mutedContests === "object" ? { ...src.mutedContests } : {},
      customReminders: src.customReminders && typeof src.customReminders === "object" ? { ...src.customReminders } : {},
      timeFormat: src.timeFormat === "24h" ? "24h" : "12h"
    };
  }

  function formatLeadLabel(minutes) {
    const m = Number(minutes);
    if (m <= 0) return "now";
    if (m === 1440) return "1 day";
    if (m % 60 === 0) {
      const h = m / 60;
      return h === 1 ? "1 hour" : `${h} hours`;
    }
    return m === 1 ? "1 minute" : `${m} minutes`;
  }

  function sanitizeUrl(raw, base) {
    if (!raw || typeof raw !== "string") return "";
    try {
      const url = base ? new URL(raw, base) : new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") return "";
      return url.href;
    } catch {
      return "";
    }
  }

  function decodeHtmlEntities(str) {
    if (!str) return "";
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    return String(str)
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&([a-z]+);/gi, (m, k) => named[k.toLowerCase()] ?? m)
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripTags(html) {
    return decodeHtmlEntities(String(html || "").replace(/<[^>]+>/g, " "));
  }

  // Parses timestamps like "2026-12-20 21:00:00+0900", "2026-11-07 13:30:00+00:00", or ISO strings.
  function parseTimestampMs(raw, defaultOffset = "") {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
    if (!raw || typeof raw !== "string") return NaN;
    let s = raw.trim().replace(" ", "T");
    // Convert "+0900" or "-0530" to "+09:00" / "-05:30" for reliable Date.parse across engines.
    s = s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
    if (defaultOffset && !/(Z|[+-]\d{2}:\d{2})$/i.test(s)) s += defaultOffset;
    return Date.parse(s);
  }

  function normalizeContest(c, nowMs = Date.now()) {
    if (!c || !c.id || !c.platform || !c.name) return null;
    const startTimeMs = Number(c.startTimeMs);
    const endTimeMs = Number(c.endTimeMs);
    if (!Number.isFinite(startTimeMs) || !Number.isFinite(endTimeMs) || endTimeMs <= startTimeMs) return null;
    if (endTimeMs <= nowMs) return null;
    const url = sanitizeUrl(c.url);
    if (!url) return null;
    const registerUrl = sanitizeUrl(c.registerUrl) || url;
    return {
      id: String(c.id),
      platform: String(c.platform),
      name: String(c.name).trim(),
      url,
      registerUrl,
      startTimeMs,
      endTimeMs,
      durationSec: Math.max(60, Math.round((endTimeMs - startTimeMs) / 1000)),
      ratedRange: c.ratedRange ? String(c.ratedRange).trim() : ""
    };
  }

  // ---- Platform parsers ----

  function parseCodeforces(payload, nowMs = Date.now()) {
    if (!payload || payload.status !== "OK" || !Array.isArray(payload.result)) return [];
    const out = [];
    for (const c of payload.result) {
      if (c.phase !== "BEFORE" && c.phase !== "CODING") continue;
      if (!Number.isFinite(c.startTimeSeconds) || !Number.isFinite(c.durationSeconds)) continue;
      const startTimeMs = c.startTimeSeconds * 1000;
      const endTimeMs = startTimeMs + c.durationSeconds * 1000;
      const item = normalizeContest({
        id: `codeforces:${c.id}`,
        platform: "codeforces",
        name: c.name,
        url: `https://codeforces.com/contest/${encodeURIComponent(c.id)}`,
        registerUrl: c.phase === "BEFORE"
          ? `https://codeforces.com/contestRegistration/${encodeURIComponent(c.id)}`
          : `https://codeforces.com/contest/${encodeURIComponent(c.id)}`,
        startTimeMs,
        endTimeMs,
        ratedRange: c.type || ""
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseCodechef(payload, nowMs = Date.now()) {
    if (!payload || payload.status !== "success") return [];
    const rawList = [
      ...(Array.isArray(payload.present_contests) ? payload.present_contests : []),
      ...(Array.isArray(payload.future_contests) ? payload.future_contests : [])
    ];
    const out = [];
    for (const c of rawList) {
      const startTimeMs = parseTimestampMs(c.contest_start_date_iso || c.contest_start_date);
      let endTimeMs = parseTimestampMs(c.contest_end_date_iso || c.contest_end_date);
      if (!Number.isFinite(endTimeMs) && Number.isFinite(startTimeMs) && Number(c.contest_duration) > 0) {
        endTimeMs = startTimeMs + Number(c.contest_duration) * 60_000;
      }
      const code = c.contest_code || c.contest_id;
      if (!code) continue;
      const url = `https://www.codechef.com/${encodeURIComponent(code)}`;
      const item = normalizeContest({
        id: `codechef:${code}`,
        platform: "codechef",
        name: c.contest_name || code,
        url,
        registerUrl: url,
        startTimeMs,
        endTimeMs
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseLeetcode(payload, nowMs = Date.now()) {
    const list = payload?.data?.allContests || payload?.data?.topTwoContests;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const c of list) {
      if (!Number.isFinite(c.startTime) || !Number.isFinite(c.duration)) continue;
      const startTimeMs = c.startTime * 1000;
      const endTimeMs = startTimeMs + c.duration * 1000;
      if (endTimeMs <= nowMs) continue;
      const slug = c.titleSlug || "";
      if (!slug) continue;
      const url = `https://leetcode.com/contest/${encodeURIComponent(slug)}/`;
      const item = normalizeContest({
        id: `leetcode:${slug}`,
        platform: "leetcode",
        name: c.title || slug,
        url,
        registerUrl: url,
        startTimeMs,
        endTimeMs
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseAtcoderSection(html, sectionId, nowMs) {
    const marker = `id="${sectionId}"`;
    const idx = html.indexOf(marker);
    if (idx === -1) return [];
    const slice = html.slice(idx);
    const tableEnd = slice.indexOf("</table>");
    if (tableEnd === -1) return [];
    const tableHtml = slice.slice(0, tableEnd);
    const tbodyMatch = tableHtml.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
    if (!tbodyMatch) return [];
    const rows = tbodyMatch[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    const out = [];
    for (const row of rows) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      if (cells.length < 3) continue;
      const timeMatch = cells[0].match(/<time[^>]*>([\s\S]*?)<\/time>/i);
      const startTimeMs = parseTimestampMs(timeMatch ? stripTags(timeMatch[1]) : stripTags(cells[0]));
      const linkMatch = cells[1].match(/<a[^>]+href=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch || !Number.isFinite(startTimeMs)) continue;
      const href = linkMatch[2];
      const name = stripTags(linkMatch[3]);
      const durText = stripTags(cells[2]);
      const durMatch = durText.match(/(\d+):(\d+)/);
      const durationMs = durMatch ? (Number(durMatch[1]) * 60 + Number(durMatch[2])) * 60_000 : 0;
      if (!durationMs) continue;
      const ratedRange = cells[3] ? stripTags(cells[3]) : "";
      const url = sanitizeUrl(href, "https://atcoder.jp");
      const slug = href.split("/").filter(Boolean).pop() || name;
      const item = normalizeContest({
        id: `atcoder:${slug}`,
        platform: "atcoder",
        name,
        url,
        registerUrl: url,
        startTimeMs,
        endTimeMs: startTimeMs + durationMs,
        ratedRange: ratedRange === "-" ? "" : ratedRange
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseAtcoder(html, nowMs = Date.now()) {
    if (!html || typeof html !== "string") return [];
    const seen = new Set();
    const out = [];
    for (const section of ["contest-table-active", "contest-table-upcoming"]) {
      for (const item of parseAtcoderSection(html, section, nowMs)) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
    }
    return out;
  }

  function parseHackerearth(payload, nowMs = Date.now()) {
    const list = payload?.response;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const c of list) {
      const startTimeMs = parseTimestampMs(c.start_utc_tz || c.start_tz);
      const endTimeMs = parseTimestampMs(c.end_utc_tz || c.end_tz);
      const url = sanitizeUrl(c.url);
      if (!url) continue;
      const slug = url.replace(/\/+$/, "").split("/").pop() || c.title;
      const item = normalizeContest({
        id: `hackerearth:${slug}`,
        platform: "hackerearth",
        name: decodeHtmlEntities(c.title),
        url,
        registerUrl: sanitizeUrl(c.subscribe) || url,
        startTimeMs,
        endTimeMs,
        ratedRange: c.challenge_type || ""
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseHackerrank(payload, nowMs = Date.now()) {
    const list = payload?.models;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const c of list) {
      if (c.ended) continue;
      if (!Number.isFinite(c.epoch_starttime)) continue;
      const startTimeMs = c.epoch_starttime * 1000;
      const endTimeMs = Number.isFinite(c.epoch_endtime) && c.epoch_endtime > c.epoch_starttime
        ? c.epoch_endtime * 1000
        : startTimeMs + 7200_000;
      const slug = c.slug || c.id;
      if (!slug) continue;
      const url = `https://www.hackerrank.com/contests/${encodeURIComponent(slug)}`;
      const item = normalizeContest({
        id: `hackerrank:${slug}`,
        platform: "hackerrank",
        name: decodeHtmlEntities(c.name),
        url,
        registerUrl: url,
        startTimeMs,
        endTimeMs
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  function parseGeeksforgeeks(payload, nowMs = Date.now()) {
    const upcoming = payload?.results?.upcoming;
    if (!Array.isArray(upcoming)) return [];
    const out = [];
    for (const c of upcoming) {
      // GeeksforGeeks returns naive ISO datetimes in IST (+05:30).
      const startTimeMs = parseTimestampMs(c.start_time, "+05:30");
      const endTimeMs = parseTimestampMs(c.end_time, "+05:30");
      const slug = c.slug || c.name;
      if (!slug) continue;
      const url = `https://practice.geeksforgeeks.org/contest/${encodeURIComponent(slug)}`;
      const item = normalizeContest({
        id: `geeksforgeeks:${slug}`,
        platform: "geeksforgeeks",
        name: decodeHtmlEntities(c.name),
        url,
        registerUrl: url,
        startTimeMs,
        endTimeMs
      }, nowMs);
      if (item) out.push(item);
    }
    return out;
  }

  // ---- Network fetchers ----

  async function fetchWithTimeout(url, options = {}, fetchImpl = fetch) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { credentials: "omit", ...options, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  const FETCHERS = {
    async codeforces(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://codeforces.com/api/contest.list?gym=false", {}, fetchImpl);
      return parseCodeforces(await res.json(), nowMs);
    },
    async codechef(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all", {}, fetchImpl);
      return parseCodechef(await res.json(), nowMs);
    },
    async leetcode(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://leetcode.com/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "{ allContests { title titleSlug startTime duration } }" })
      }, fetchImpl);
      return parseLeetcode(await res.json(), nowMs);
    },
    async atcoder(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://atcoder.jp/contests/", {}, fetchImpl);
      return parseAtcoder(await res.text(), nowMs);
    },
    async hackerearth(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://www.hackerearth.com/chrome-extension/events/", {}, fetchImpl);
      return parseHackerearth(await res.json(), nowMs);
    },
    async hackerrank(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://www.hackerrank.com/rest/contests/upcoming?limit=30", {}, fetchImpl);
      return parseHackerrank(await res.json(), nowMs);
    },
    async geeksforgeeks(fetchImpl, nowMs) {
      const res = await fetchWithTimeout("https://practiceapi.geeksforgeeks.org/api/vr/events/?page_number=1&sub_type=all&type=contest", {}, fetchImpl);
      return parseGeeksforgeeks(await res.json(), nowMs);
    }
  };

  async function fetchAllContests(platformIds = PLATFORMS.map((p) => p.id), fetchImpl = fetch, nowMs = Date.now()) {
    const targets = platformIds.filter((id) => FETCHERS[id]);
    const settled = await Promise.allSettled(targets.map((id) => FETCHERS[id](fetchImpl, nowMs)));
    const contests = [];
    const errors = {};
    targets.forEach((id, i) => {
      const result = settled[i];
      if (result.status === "fulfilled") contests.push(...result.value);
      else errors[id] = result.reason?.message || "Failed to load";
    });
    contests.sort((a, b) => a.startTimeMs - b.startTimeMs || a.durationSec - b.durationSec || a.name.localeCompare(b.name));
    return { updatedAt: nowMs, contests, errors };
  }

  // ---- Formatting & Calendar ----

  function formatDuration(durationSec) {
    const totalMin = Math.max(1, Math.round(durationSec / 60));
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) return hours ? `${days}d ${hours}h` : `${days}d`;
    if (hours > 0) return mins ? `${hours}h ${mins}m` : `${hours}h`;
    return `${mins}m`;
  }

  function formatCountdown(targetMs, nowMs = Date.now()) {
    const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const days = Math.floor(diffSec / 86400);
    const hours = Math.floor((diffSec % 86400) / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m`;
    if (hours > 0) return `${hours}h ${pad(mins)}m ${pad(secs)}s`;
    if (mins > 0) return `${mins}m ${pad(secs)}s`;
    return `${secs}s`;
  }

  function toGoogleUtcDate(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }

  function googleCalendarUrl(contest) {
    const platform = PLATFORM_MAP[contest.platform]?.name || contest.platform;
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: `[${platform}] ${contest.name}`,
      dates: `${toGoogleUtcDate(contest.startTimeMs)}/${toGoogleUtcDate(contest.endTimeMs)}`,
      details: `Contest: ${contest.url}${contest.registerUrl && contest.registerUrl !== contest.url ? `\nRegister: ${contest.registerUrl}` : ""}`,
      location: contest.url
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  const api = {
    PLATFORMS,
    PLATFORM_MAP,
    NOTIFY_TIMINGS,
    CONTESTS_CACHE_KEY,
    CONTESTS_PREFS_KEY,
    CACHE_TTL_MS,
    DEFAULT_PREFS,
    mergePrefs,
    formatLeadLabel,
    sanitizeUrl,
    decodeHtmlEntities,
    parseTimestampMs,
    normalizeContest,
    parseCodeforces,
    parseCodechef,
    parseLeetcode,
    parseAtcoder,
    parseHackerearth,
    parseHackerrank,
    parseGeeksforgeeks,
    fetchAllContests,
    formatDuration,
    formatCountdown,
    googleCalendarUrl
  };

  root.ZenithContests = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
