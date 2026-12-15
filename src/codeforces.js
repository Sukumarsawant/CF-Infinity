// Zenith on Codeforces contest pages: Carrot-accurate live rating prediction for you and your rivals,
// plotted each minute.
(() => {
  const Z = globalThis.Zenith;
  // Only the contest's main page (/contest/<id>), not problems, standings or submit pages.
  const match = location.pathname.match(/^\/contest\/(\d+)\/?$/);
  if (!match || !Z) return;
  const contestId = match[1];
  const POLL_MS = 60_000;
  const OVERRIDE_KEY = "zenith-cf-handle";
  const RIVALS_KEY = "zenith-rival-list"; // shared by every contest
  const rivalHistKey = `zenith-rivals-${contestId}`;

  const panel = Z.createPanel({
    loginUrl: `https://codeforces.com/enter?back=${encodeURIComponent(location.pathname + location.search)}`,
    sidebar: "#sidebar"
  });
  if (!panel) return;

  let signedIn = "";
  let handle = "";
  let manual = false;
  let history = []; // your line: [{ elapsed, rating, rank, delta }]
  let rivals = []; // handles, in the order they were added
  let rivalHist = {}; // lower-case handle -> points
  let rivalNotes = {}; // lower-case handle -> short note when there is no line yet
  let profileRatings = new Map(); // lower-case handle -> current rating, for handle colours
  let ratings = null; // rating before this contest, from user.ratedList
  let contest = null;
  let official = null; // contest.ratingChanges once the contest is rated
  let timer = null;
  let duration = null; // contest length, remembered so a recorded line can be drawn before loading
  let busy = false;
  let notice = null; // a one-off message, such as an unknown rival, kept through the next update
  let noticeUpdates = 0;

  const lc = (h) => h.toLowerCase();
  const historyKey = () => `zenith-history-${contestId}-${lc(handle)}`;

  init();

  async function init() {
    const settings = await Z.loadSettings();
    if (!settings.liveGraph) { panel.root.remove(); return; }
    Z.onSettingsChange((next) => { if (!next.liveGraph) { clearTimeout(timer); panel.root.remove(); } });
    signedIn = getSignedInHandle();
    const override = await Z.load(OVERRIDE_KEY);
    handle = override || signedIn;
    manual = !!override && override !== signedIn;
    rivals = ((await Z.load(RIVALS_KEY)) || []).slice(0, Z.MAX_RIVALS);
    rivalHist = (await Z.load(rivalHistKey)) || {};
    if (handle) history = (await Z.load(historyKey())) || [];
    panel.setUser(handle, null, { manual });

    panel.onHandleChange(async (value) => {
      handle = value || signedIn;
      manual = !!value && lc(value) !== lc(signedIn);
      Z.save(OVERRIDE_KEY, manual ? value : "");
      history = handle ? (await Z.load(historyKey())) || [] : [];
      panel.setHeadline(null);
      panel.setUser(handle, profileRatings.get(lc(handle)) ?? null, { manual });
      loadProfiles([handle]);
      schedule(0);
    });
    panel.onRivalAdd(addRival);
    panel.onRivalRemove((h) => {
      rivals = rivals.filter((r) => lc(r) !== lc(h));
      Z.save(RIVALS_KEY, rivals);
      render();
    });

    if (!handle) panel.setEmpty("Sign in to Codeforces, or press ✎ to enter a handle.");
    // The line recorded earlier shows straight away, before Codeforces answers.
    duration = (await Z.load(`zenith-cdur-${contestId}`)) || null;
    render();
    // Standings first: they're what the graph needs, and handle colours can wait a moment.
    schedule(0);
    loadProfiles([handle, ...rivals]);
  }

  // The big rating list is cached by Z.cfRatedList; its request starts alongside the standings
  // request, so the two downloads overlap.
  function loadRatings() {
    if (ratings) return Promise.resolve(ratings);
    return Z.cfRatedList(contestId).then((m) => (ratings = m));
  }

  async function addRival(value) {
    // A new try starts clean, so an earlier "no user" message can't linger after a good handle.
    notice = null;
    panel.setMessage(null);
    if (rivals.some((r) => lc(r) === lc(value)) || lc(value) === lc(handle)) return;
    if (rivals.length >= Z.MAX_RIVALS) return;
    try {
      const [user] = await api("user.info", { handles: value });
      rivals.push(user.handle);
      profileRatings.set(lc(user.handle), user.rating ?? null);
      Z.save(RIVALS_KEY, rivals);
      notice = null;
      panel.setMessage(null);
      render();
      schedule(0);
    } catch {
      notice = `Codeforces has no user called ${value}.`;
      noticeUpdates = 0;
      panel.setMessage(notice);
    }
  }

  async function loadProfiles(handles) {
    const list = handles.filter(Boolean);
    if (!list.length) return;
    try {
      const users = await api("user.info", { handles: list.join(";") });
      for (const u of users) profileRatings.set(lc(u.handle), u.rating ?? null);
    } catch { /* colours are a nicety; a missing handle shows up elsewhere */ }
    panel.setUser(handle, profileRatings.get(lc(handle)) ?? null, { manual });
    render();
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(update, ms);
  }

  const api = (method, params) => Z.cfApi(method, params);

  async function update() {
    if (busy) return;
    busy = true;
    try {
      const standingsP = api("contest.standings", { contestId });
      const ratingsP = loadRatings();
      ratingsP.catch(() => {});
      const result = await standingsP;
      contest = result.contest;
      if (duration !== contest.durationSeconds) { duration = contest.durationSeconds; Z.save(`zenith-cdur-${contestId}`, duration); }
      const now = Date.now();
      const start = contest.startTimeSeconds * 1000;
      const end = start + contest.durationSeconds * 1000;
      if (now < start) {
        panel.setEmpty(`Starts ${new Date(start).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}. The graph begins then.`);
        schedule(Math.min(POLL_MS, Math.max(1000, start - now)));
        return;
      }
      if (now >= end && contest.phase === "FINISHED") {
        render();
        await showFinal();
        return;
      }
      const unrated = Z.cfUnratedReason(contest, result.rows);
      if (unrated) {
        panel.setEmpty(unrated);
        return;
      }
      if (!ratings) await ratingsP;
      const contestants = Z.cfContestants(contest, result.rows, (h) => (ratings.has(lc(h)) ? ratings.get(lc(h)) : null));
      const elapsed = Math.max(0, Math.min(contest.durationSeconds, Math.floor(now / 1000 - contest.startTimeSeconds)));
      const predictions = contestants.length ? Z.predictCodeforces(contestants, handle || null) : new Map();

      // Your line.
      const mine = handle ? predictions.get(lc(handle)) : null;
      if (mine) {
        history = addPoint(history, elapsed, mine);
        Z.save(historyKey(), history);
        const newRating = mine.effectiveRating + mine.delta;
        const perf = mine.performance === Infinity ? "∞" : mine.performance;
        panel.setHeadline(newRating, mine.delta, `Rank ${mine.rank} / ${contestants.length} · Perf ${perf}`);
      }

      // Rivals' lines, from the same prediction run (no extra requests).
      rivalNotes = {};
      for (const r of rivals) {
        const p = predictions.get(lc(r));
        if (p) rivalHist[lc(r)] = addPoint(rivalHist[lc(r)] || [], elapsed, p);
        else rivalNotes[lc(r)] = "no submission yet";
      }
      Z.save(rivalHistKey, rivalHist);

      const anyLine = history.length || rivals.some((r) => rivalHist[lc(r)]?.length);
      if (!handle) panel.setEmpty("Sign in to Codeforces, or press ✎ to enter a handle.");
      else if (!mine && !anyLine) {
        panel.setEmpty(contestants.length
          ? "Codeforces adds you to the standings after your first submission. Your line starts then."
          : "Codeforces hasn't published standings for this contest yet.");
      } else panel.setEmpty(null);
      if (notice && noticeUpdates++ >= 1) notice = null;
      panel.setMessage(notice || (!mine && handle && anyLine
        ? "Your line starts after your first submission."
        : now >= end ? "Contest over. Official ratings usually follow within a few hours." : null));
      render();
      schedule(POLL_MS);
    } catch (error) {
      panel.setMessage(error.message);
      schedule(POLL_MS);
    } finally {
      busy = false;
    }
  }

  function addPoint(points, elapsed, p) {
    const out = points.slice();
    const rating = p.effectiveRating + p.delta;
    if (!out.length) out.push({ elapsed: 0, rating: p.effectiveRating });
    const point = { elapsed, rating, rank: p.rank, delta: p.delta };
    if (out.at(-1).elapsed === elapsed) out[out.length - 1] = point;
    else out.push(point);
    if (out.length > 400) out.splice(1, 1);
    return out;
  }

  async function showFinal() {
    try {
      if (!official) official = new Map((await api("contest.ratingChanges", { contestId })).map((c) => [lc(c.handle), c]));
    } catch {
      if (!history.length) panel.setEmpty("The graph is recorded live while this page is open, or shows the official result once Codeforces publishes it.");
      return;
    }
    if (!official.size) {
      if (!history.length) panel.setEmpty("Codeforces hasn't published the official ratings yet.");
      panel.setMessage("Official ratings aren't out yet.");
      schedule(5 * POLL_MS);
      return;
    }
    const mine = handle ? official.get(lc(handle)) : null;
    if (mine) {
      panel.setHeadline(mine.newRating, mine.newRating - mine.oldRating, `Final rank ${mine.rank}`);
      panel.setEmpty(null);
    } else if (!history.length) {
      panel.setEmpty(handle ? `${handle} didn't take part in this contest.` : "Sign in to Codeforces, or press ✎ to enter a handle.");
    }
    rivalNotes = {};
    for (const r of rivals) if (!official.has(lc(r)) && !rivalHist[lc(r)]?.length) rivalNotes[lc(r)] = "didn't take part";
    panel.setMessage(null);
    render();
  }

  // Lines for the chart. A past contest with no live recording gets a start-to-finish line.
  function lineFor(h, recorded) {
    if (recorded?.length) return { points: recorded, dashed: false };
    const o = official?.get(lc(h));
    if (o && contest) {
      return { points: [{ elapsed: 0, rating: o.oldRating }, { elapsed: contest.durationSeconds, rating: o.newRating, rank: o.rank }], dashed: true };
    }
    return { points: [], dashed: false };
  }

  function render() {
    const series = [];
    const chips = [];
    rivals.forEach((r, i) => {
      const color = Z.RIVAL_COLORS[i % Z.RIVAL_COLORS.length];
      const line = lineFor(r, rivalHist[lc(r)]);
      series.push({ name: r, color, ...line });
      const last = line.points.at(-1);
      chips.push({
        handle: r,
        color,
        userRating: profileRatings.get(lc(r)) ?? null,
        rating: line.points.length > 1 ? last.rating : null,
        delta: line.points.length > 1 ? last.rating - line.points[0].rating : null,
        note: rivalNotes[lc(r)] || (contest ? "" : "waiting for the contest")
      });
    });
    if (handle) series.push({ name: handle, color: Z.MAIN_COLOR, main: true, ...lineFor(handle, history) });
    panel.setRivals(chips);
    if (series.some((s) => s.points.length)) panel.draw(series, contest?.durationSeconds || duration || 7200);
  }

  function getSignedInHandle() {
    const link = document.querySelector('#header a[href^="/profile/"], .lang-chooser a[href^="/profile/"]');
    return link ? decodeURIComponent(link.pathname.split("/").pop()) : "";
  }
})();
