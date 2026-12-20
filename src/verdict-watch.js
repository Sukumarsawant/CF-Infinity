// On submission pages Codeforces updates each verdict live. When one of your own rows reads accepted,
// the problem's timer is stopped and the problem marked solved, with no API calls. An open problem tab
// hears of it through storage.
(() => {
  const Z = globalThis.Zenith;
  const table = document.querySelector("table.status-frame-datatable");
  const me = Z?.signedInHandle?.().toLowerCase();
  if (!table || !me) return;
  const seenAt = new Map(); // submission id -> when it was first seen still being judged
  const done = new Set();
  let queue = Promise.resolve();

  // When the submission was sent, from Codeforces; judging time isn't counted.
  let recent = null;
  async function sentAt(id, fallback) {
    try {
      recent ||= Z.cfApi("user.status", { handle: me, from: 1, count: 30 });
      let hit = (await recent).find((x) => String(x.id) === id);
      if (!hit) hit = (await (recent = Z.cfApi("user.status", { handle: me, from: 1, count: 30 }))).find((x) => String(x.id) === id);
      return hit ? hit.creationTimeSeconds * 1000 : fallback;
    } catch { recent = null; return fallback; }
  }

  async function accept(key, id, seen) {
    const timers = (await Z.loadStore("zenith-timers")) || {};
    const timer = timers[key];
    // A timer you paused yourself, or already stopped, is left as it is.
    const active = timer && (timer.startedAt || timer.autoPaused);
    const at = active ? await sentAt(id, seen) : seen;
    // An accept from before this timer started (an old solve) doesn't stop it.
    if (active && !(timer.startedAt && at < timer.startedAt - 60_000)) {
      if (timer.startedAt) {
        const prevElapsed = Number(timer.elapsed) || 0;
        const delta = Math.max(0, at - timer.startedAt);
        timer.elapsed = prevElapsed + delta;
        if (timer.phase === "code") {
          timer.codeElapsed = (Number(timer.codeElapsed) || 0) + delta;
          if (timer.logicElapsed == null) timer.logicElapsed = prevElapsed;
        } else {
          timer.logicElapsed = (timer.logicElapsed != null ? Number(timer.logicElapsed) || 0 : prevElapsed) + delta;
          if (timer.codeElapsed == null) timer.codeElapsed = 0;
        }
      }
      timer.startedAt = null;
      timer.autoPaused = false;
      Z.saveStore("zenith-timers", timers);
    }
    const cacheKey = `zenith-solved-${me}`;
    const cache = await Z.loadStore(cacheKey);
    if (cache && !cache.solved.includes(key)) {
      cache.solved.push(key);
      cache.tried = cache.tried.filter((k) => k !== key);
      Z.saveStore(cacheKey, cache);
    }
    Z.saveStore("zenith-accepted", { key, at });
  }

  function scan() {
    for (const row of table.querySelectorAll("tr[data-submission-id]")) {
      const id = row.getAttribute("data-submission-id");
      if (done.has(id)) continue;
      const author = row.querySelector('a[href^="/profile/"]');
      if (!author || decodeURIComponent(author.getAttribute("href").split("/profile/")[1]).toLowerCase() !== me) continue;
      // The verdict code, not the words: they change with the season ("Happy New Year!").
      if (!row.querySelector('[submissionverdict="OK"], .verdict-accepted')) {
        if (row.querySelector('[waiting="true"], .verdict-waiting') && !seenAt.has(id)) seenAt.set(id, Date.now());
        continue;
      }
      const href = row.querySelector('a[href*="/problem/"]')?.getAttribute("href") || "";
      const m = href.match(/\/(?:contest|gym|problemset\/problem)\/(\d+)\/(?:problem\/)?(\w+)/);
      if (!m) continue;
      done.add(id);
      const seen = seenAt.get(id) || Date.now();
      // One at a time, so two accepted rows don't overwrite each other's saved timer.
      queue = queue.then(() => accept(`${m[1]}-${m[2].toUpperCase()}`, id, seen));
    }
  }
  new MutationObserver(scan).observe(table, { subtree: true, childList: true, attributes: true });
  scan();
})();
