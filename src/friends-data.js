// Shared by the friends features (the box on problem pages, the Friends column on the problemset):
// the handles you track, and what each of them solved or tried. Kept 2 minutes so a fresh solve shows soon.
(() => {
  const Z = (globalThis.Zenith = globalThis.Zenith || {});
  if (Z.solvedMap || !Z.cfApi) return;
  Z.TRACKED_KEY = "zenith-tracker-extra";
  const SOLVES_KEY = "zenith-tracked-solves";
  const TTL = 2 * 60_000; // short, so a solve a friend just made shows up on the next visit
  Z.trackedHandles = async () => (await Z.loadStore(Z.TRACKED_KEY)) || [];

  // What a handle did on every problem, as "contestId-INDEX": solved -> its first accepted submission,
  // tried -> its latest submission on problems with no accepted one yet. Kept 2 minutes.
  // A busy Codeforces API answers "call limit exceeded"; that is retried once before giving up.
  const inflight = new Map();
  Z.solvedMap = (handle) => {
    const k = handle.toLowerCase();
    if (!inflight.has(k)) inflight.set(k, readSolves(handle).finally(() => inflight.delete(k)));
    return inflight.get(k);
  };
  async function readSolves(handle) {
    const all = (await Z.loadStore(SOLVES_KEY)) || {};
    const key = handle.toLowerCase();
    if (all[key] && all[key].tried && Date.now() - all[key].at < TTL) return { solved: all[key].map, tried: all[key].tried };
    let subs;
    try { subs = await Z.cfApi("user.status", { handle }); } catch (error) {
      if (!/limit/i.test(error.message)) throw error;
      await new Promise((r) => setTimeout(r, 2500));
      subs = await Z.cfApi("user.status", { handle });
    }
    const map = {}, tried = {};
    for (const s of subs) {
      if (s.problem.contestId == null) continue;
      const k = `${s.problem.contestId}-${s.problem.index}`.toUpperCase();
      const row = [s.id, s.creationTimeSeconds, s.contestId ?? s.problem.contestId, s.verdict];
      if (s.verdict === "OK") { if (!map[k] || map[k][1] > s.creationTimeSeconds) map[k] = row; }
      else if (!tried[k] || tried[k][1] < s.creationTimeSeconds) tried[k] = row;
    }
    for (const k of Object.keys(map)) delete tried[k];
    const fresh = (await Z.loadStore(SOLVES_KEY)) || {};
    fresh[key] = { at: Date.now(), map, tried };
    // Keep the 60 most recently read handles.
    const keys = Object.keys(fresh).sort((a, b) => fresh[b].at - fresh[a].at);
    for (const k of keys.slice(60)) delete fresh[k];
    Z.saveStore(SOLVES_KEY, fresh);
    return { solved: map, tried };
  }
})();
