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

  async function accept(key, at) {
    const timers = (await Z.loadStore("zenith-timers")) || {};
    const timer = timers[key];
    // A timer you paused yourself, or already stopped, is left as it is.
    if (timer && (timer.startedAt || timer.autoPaused)) {
      if (timer.startedAt) timer.elapsed += Math.max(0, at - timer.startedAt);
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
      const at = seenAt.get(id) || Date.now();
      // One at a time, so two accepted rows don't overwrite each other's saved timer.
      queue = queue.then(() => accept(`${m[1]}-${m[2].toUpperCase()}`, at));
    }
  }
  new MutationObserver(scan).observe(table, { subtree: true, childList: true, attributes: true });
  scan();
})();
