(() => {
  const ROOT_ID = "cf-live-rating-graph";
  if (document.getElementById(ROOT_ID)) return;

  const contestMatch = location.pathname.match(/\/contest\/(\d+)/);
  if (!contestMatch) return;
  const contestId = contestMatch[1];
  const REFRESH_MS = 60_000;

  const root = document.createElement("section");
  root.id = ROOT_ID;
  root.innerHTML = `
    <div class="cf-live-head">
      <div><div class="cf-live-eyebrow">LIVE CONTEST TRACKER</div><h2>Rating prediction</h2></div>
      <button class="cf-live-collapse" type="button" aria-label="Collapse graph">−</button>
    </div>
    <div class="cf-live-controls">
      <label for="cf-live-handle">Codeforces handle</label>
      <div class="cf-live-input-row"><input id="cf-live-handle" autocomplete="username" placeholder="Enter your handle"><button id="cf-live-save" type="button">Track</button></div>
    </div>
    <div class="cf-live-stats"><div><span>Predicted change</span><strong id="cf-live-delta">—</strong></div><div><span>Current rank</span><strong id="cf-live-rank">—</strong></div><div><span>Current rating</span><strong id="cf-live-rating">—</strong></div></div>
    <div class="cf-live-chart-wrap"><canvas id="cf-live-chart" aria-label="Predicted rating over contest time"></canvas><div id="cf-live-empty">Enter your handle to start tracking.</div></div>
    <div class="cf-live-footer"><span id="cf-live-status">Waiting for handle</span><span>Prediction · updates every minute</span></div>`;

  const anchor = document.querySelector(".datatable");
  if (anchor?.parentElement) anchor.parentElement.insertBefore(root, anchor);
  else document.querySelector("#pageContent, #content")?.prepend(root);
  if (!root.isConnected) return;

  const $ = (selector) => root.querySelector(selector);
  const handleInput = $("#cf-live-handle");
  const status = $("#cf-live-status");
  const history = [];
  let busy = false;

  chrome.storage.local.get([`cf-live-handle-${contestId}`], (saved) => {
    const savedHandle = saved[`cf-live-handle-${contestId}`];
    if (savedHandle) handleInput.value = savedHandle;
    else {
      const profileLink = document.querySelector('#header a[href^="/profile/"]');
      if (profileLink) handleInput.value = decodeURIComponent(profileLink.pathname.split("/").pop());
    }
    if (handleInput.value.trim()) refresh();
  });

  $("#cf-live-save").addEventListener("click", () => {
    const handle = handleInput.value.trim();
    if (!handle) return;
    chrome.storage.local.set({ [`cf-live-handle-${contestId}`]: handle });
    history.length = 0;
    refresh();
  });
  handleInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#cf-live-save").click();
  });
  $(".cf-live-collapse").addEventListener("click", (event) => {
    root.classList.toggle("cf-live-collapsed");
    event.currentTarget.textContent = root.classList.contains("cf-live-collapsed") ? "+" : "−";
  });
  setInterval(refresh, REFRESH_MS);

  async function api(method, params = "") {
    const response = await fetch(`https://codeforces.com/api/${method}?${params}`, { credentials: "omit" });
    if (!response.ok) throw new Error(`Codeforces API returned ${response.status}`);
    const payload = await response.json();
    if (payload.status !== "OK") throw new Error(payload.comment || "Codeforces API request failed");
    return payload.result;
  }

  async function refresh() {
    const handle = handleInput.value.trim();
    if (!handle || busy) return;
    busy = true;
    status.textContent = "Updating standings…";
    try {
      const [standings, ratedUsers] = await Promise.all([
        api("contest.standings", `contestId=${contestId}`),
        api("user.ratedList", `contestId=${contestId}`)
      ]);
      const ratingByHandle = new Map(ratedUsers.map((user) => [user.handle.toLowerCase(), user.rating]));
      const contestants = standings.rows
        .filter((row) => row.party.participantType === "CONTESTANT" && row.party.members?.length)
        .map((row) => ({
          handle: row.party.members[0].handle,
          score: row.points,
          penalty: row.penalty,
          rating: ratingByHandle.get(row.party.members[0].handle.toLowerCase()) ?? 0
        }));
      contestants.sort((a, b) => b.score - a.score || a.penalty - b.penalty);
      const rank = contestants.findIndex((row) => row.handle.toLowerCase() === handle.toLowerCase());
      if (rank < 0) throw new Error("Handle is not in the public official standings yet.");

      const predictedDelta = predictDelta(contestants, rank);
      const currentRating = contestants[rank].rating;
      const elapsed = Math.max(0, Math.floor((Date.now() / 1000) - standings.contest.startTimeSeconds));
      history.push({ elapsed, rating: currentRating + predictedDelta });
      if (history.length > 180) history.shift();
      $("#cf-live-delta").textContent = `${predictedDelta >= 0 ? "+" : ""}${predictedDelta}`;
      $("#cf-live-delta").className = predictedDelta >= 0 ? "cf-live-positive" : "cf-live-negative";
      $("#cf-live-rank").textContent = `${rank + 1} / ${contestants.length}`;
      $("#cf-live-rating").textContent = currentRating ? currentRating : "Unrated";
      $("#cf-live-empty").hidden = true;
      drawChart(history, standings.contest.durationSeconds);
      const updateTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      status.textContent = `Updated ${updateTime}`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
    }
  }

  function predictDelta(rows, userRank) {
    // Estimate performance from the expected rank of every rated official contestant.
    // Codeforces' published model maps performance to expected rank with an Elo curve.
    const rated = rows.filter((row) => row.rating > 0);
    const target = rows[userRank];
    const actualRank = userRank + 1;
    if (!target.rating) return 0;
    const expectedRank = (performance) => 1 + rated.reduce((sum, row) => {
      if (row.handle.toLowerCase() === target.handle.toLowerCase()) return sum;
      return sum + 1 / (1 + 10 ** ((performance - row.rating) / 400));
    }, 0);
    let low = 1;
    let high = 5000;
    for (let i = 0; i < 40; i += 1) {
      const mid = (low + high) / 2;
      if (expectedRank(mid) < actualRank) high = mid;
      else low = mid;
    }
    return Math.round((Math.round((low + high) / 2) - target.rating) / 2);
  }

  function drawChart(points, duration) {
    const canvas = $("#cf-live-chart");
    const rect = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.max(320, rect.width * scale);
    canvas.height = 190 * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const width = canvas.width / scale;
    const height = canvas.height / scale;
    const pad = { left: 42, right: 12, top: 14, bottom: 26 };
    const values = points.map((point) => point.rating);
    const min = Math.floor((Math.min(...values) - 20) / 50) * 50;
    const max = Math.ceil((Math.max(...values) + 20) / 50) * 50 || min + 100;
    const x = (seconds) => pad.left + Math.min(1, seconds / Math.max(duration, 1)) * (width - pad.left - pad.right);
    const y = (value) => pad.top + (max - value) / Math.max(1, max - min) * (height - pad.top - pad.bottom);
    ctx.clearRect(0, 0, width, height);
    ctx.font = "11px system-ui, sans-serif";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i += 1) {
      const value = min + ((max - min) * i) / 3;
      const yPos = y(value);
      ctx.strokeStyle = "rgba(148,163,184,.15)";
      ctx.beginPath(); ctx.moveTo(pad.left, yPos); ctx.lineTo(width - pad.right, yPos); ctx.stroke();
      ctx.fillStyle = "#94a3b8"; ctx.fillText(Math.round(value), 2, yPos + 4);
    }
    ctx.strokeStyle = "#a3e635";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    points.forEach((point, index) => {
      const px = x(point.elapsed); const py = y(point.rating);
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    const last = points[points.length - 1];
    ctx.fillStyle = "#d9f99d"; ctx.beginPath(); ctx.arc(x(last.elapsed), y(last.rating), 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Start", pad.left, height - 6);
    ctx.fillText("Contest time", width - 91, height - 6);
  }
})();
