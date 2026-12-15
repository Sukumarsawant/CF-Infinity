// Codeforces rating prediction, ported from Carrot (MIT, (c) 2020 Soumik Sarkar,
// https://github.com/meooow25/carrot), which adapts TLE's calculator by algmyr, based on
// Mike Mirzayanov's original Codeforces rating code. Carrot uses an FFT for the seed
// convolution; this port convolves directly over distinct ratings, which is fast enough
// for one contest and keeps the extension dependency-free.
(() => {
  const Z = (globalThis.Zenith = globalThis.Zenith || {});

  const DEFAULT_RATING = 1400;
  const MAX_RATING = 6000;
  const MIN_RATING = -500;
  const RANGE = MAX_RATING - MIN_RATING;
  const ELO_OFFSET = RANGE;
  const RATING_OFFSET = -MIN_RATING;

  // Probability that a contestant rated x beats one rated y is WIN[y - x + ELO_OFFSET].
  const WIN = new Float64Array(2 * RANGE + 1);
  for (let i = -RANGE; i <= RANGE; i += 1) WIN[i + ELO_OFFSET] = 1 / (1 + Math.pow(10, i / 400));

  function binarySearch(left, right, predicate) {
    while (left < right) {
      const mid = Math.floor((left + right) / 2);
      if (predicate(mid)) right = mid;
      else left = mid + 1;
    }
    return left;
  }

  function clampRating(r) {
    return Math.max(MIN_RATING, Math.min(MAX_RATING - 1, Math.round(r)));
  }

  /**
   * contestants: [{ handle, points, penalty, rating }] where rating is the pre-contest
   * rating, or null for an unrated account (treated as 1400, like Codeforces).
   * Returns Map(lowercase handle -> { rank, delta, performance, effectiveRating }).
   * Pass perfFor to also compute performance: a handle, a list or Set of handles, or true for everyone.
   */
  function predictCodeforces(contestants, perfFor = null) {
    const list = contestants.map((c) => ({
      ...c,
      effectiveRating: clampRating(c.rating == null ? DEFAULT_RATING : c.rating),
      rank: 0,
      delta: 0
    }));
    const n = list.length;
    if (!n) return new Map();

    // seed[r] = 1 + sum over contestants j of P(j beats someone rated r).
    const counts = new Map();
    for (const c of list) counts.set(c.effectiveRating, (counts.get(c.effectiveRating) || 0) + 1);
    const seed = new Float64Array(RANGE);
    for (let r = 0; r < RANGE; r += 1) {
      const rating = r - RATING_OFFSET;
      let s = 1;
      for (const [other, count] of counts) s += count * WIN[rating - other + ELO_OFFSET];
      seed[r] = s;
    }
    const getSeed = (r, exclude) => seed[r + RATING_OFFSET] - WIN[r - exclude + ELO_OFFSET];

    // Ties share the worst rank of their group.
    list.sort((a, b) => (a.points !== b.points ? b.points - a.points : a.penalty - b.penalty));
    let lastPoints;
    let lastPenalty;
    let rank = 0;
    for (let i = n - 1; i >= 0; i -= 1) {
      const c = list[i];
      if (c.points !== lastPoints || c.penalty !== lastPenalty) {
        lastPoints = c.points;
        lastPenalty = c.penalty;
        rank = i + 1;
      }
      c.rank = rank;
    }

    const rankToRating = (targetRank, selfRating) =>
      binarySearch(2, MAX_RATING, (r) => getSeed(r, selfRating) < targetRank) - 1;
    const calcDelta = (c, assumedRating) => {
      const s = getSeed(assumedRating, c.effectiveRating);
      const midRank = Math.sqrt(c.rank * s);
      return Math.trunc((rankToRating(midRank, c.effectiveRating) - assumedRating) / 2);
    };

    for (const c of list) c.delta = calcDelta(c, c.effectiveRating);

    list.sort((a, b) => b.effectiveRating - a.effectiveRating);
    let adjustment = Math.trunc(-list.reduce((sum, c) => sum + c.delta, 0) / n) - 1;
    for (const c of list) c.delta += adjustment;
    const zeroSumCount = Math.min(4 * Math.round(Math.sqrt(n)), n);
    const topSum = list.slice(0, zeroSumCount).reduce((sum, c) => sum + c.delta, 0);
    const inc = Math.min(Math.max(Math.trunc(-topSum / zeroSumCount), -10), 0);
    adjustment += inc;
    for (const c of list) c.delta += inc;

    const wantPerf = perfFor === true
      ? () => true
      : (() => {
        const set = new Set((typeof perfFor === "string" ? [perfFor] : [...(perfFor || [])]).map((h) => h.toLowerCase()));
        return (key) => set.has(key);
      })();
    const out = new Map();
    for (const c of list) {
      const key = c.handle.toLowerCase();
      let performance = null;
      if (wantPerf(key)) {
        performance = c.rank === 1
          ? Infinity
          : binarySearch(MIN_RATING, MAX_RATING, (r) => calcDelta(c, clampRating(r)) + adjustment <= 0);
      }
      out.set(key, { rank: c.rank, delta: c.delta, performance, effectiveRating: c.effectiveRating, rating: c.rating });
    }
    return out;
  }

  Z.predictCodeforces = predictCodeforces;
  Z.CF_DEFAULT_RATING = DEFAULT_RATING;
  if (typeof module !== "undefined") module.exports = { predictCodeforces };
})();
