(() => {
  const ROOT_ID = "zenith-live-graph";
  if (document.getElementById(ROOT_ID)) return;

  const match = location.pathname.match(/\/contest\/(\d+)/);
  if (!match) return;
  const contestId = match[1];
  const POLL_MS = 60_000;

  const root = document.createElement("section");
  root.id = ROOT_ID;
  root.innerHTML = `
    <header class="zenith-head">
      <div><h2>Live Ratings Graph</h2><p id="zenith-subtitle">Your predicted rating during this contest</p></div>
      <button class="zenith-collapse" type="button" aria-label="Collapse graph">−</button>
    </header>
    <div class="zenith-connect"><span id="zenith-account">Checking Codeforces account…</span><a id="zenith-login" class="zenith-login" href="#">Connect Codeforces</a></div>
    <div class="zenith-chart-wrap"><canvas id="zenith-chart" aria-label="Predicted live Codeforces rating by contest minute"></canvas><div id="zenith-empty">The graph will start when the contest begins.</div></div>
    <footer class="zenith-foot"><span id="zenith-status">Waiting for contest</span><span id="zenith-current">—</span></footer>`;

  const anchor = document.querySelector(".datatable");
  if (anchor?.parentElement) anchor.parentElement.insertBefore(root, anchor);
  else document.querySelector("#pageContent, #content")?.prepend(root);
  if (!root.isConnected) return;

  const $ = (selector) => root.querySelector(selector);
  const canvas = $("#zenith-chart");
  const status = $("#zenith-status");
  let history = [];
  let handle = "";
  let ratings = null;
  let nextPoll = 0;
  let contest = null;
  let busy = false;

  const profileHandle = getSignedInHandle();
  handle = profileHandle;
  if (handle) {
    chrome.storage.local.get([historyKey()], (saved) => {
      history = saved[historyKey()] || [];
      drawChart(history, contest?.durationSeconds || 7200);
      update();
    });
  } else {
    $("#zenith-account").textContent = "Sign in to Codeforces to track your account.";
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    $("#zenith-login").href = `https://codeforces.com/enter?back=${encodeURIComponent(returnTo)}`;
    $("#zenith-empty").textContent = "Sign in to Codeforces, then the graph will start when the contest begins.";
    update();
  }
  if (handle) {
    $("#zenith-account").textContent = `Connected as ${handle}`;
    $("#zenith-login").hidden = true;
  }

  $(".zenith-collapse").addEventListener("click", (event) => {
    root.classList.toggle("zenith-collapsed");
    event.currentTarget.textContent = root.classList.contains("zenith-collapsed") ? "+" : "−";
  });
  window.addEventListener("resize", () => drawChart(history, contest?.durationSeconds || 7200));

  async function api(method, params = "") {
    const wait = Math.max(0, nextPoll - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    nextPoll = Date.now() + 2100;
    const response = await fetch(`https://codeforces.com/api/${method}?${params}`, { credentials: "omit" });
    if (!response.ok) throw new Error(`Codeforces API returned ${response.status}`);
    const payload = await response.json();
    if (payload.status !== "OK") throw new Error(payload.comment || "Codeforces API request failed");
    return payload.result;
  }

  async function update() {
    if (busy) return;
    busy = true;
    try {
      const result = await api("contest.standings", `contestId=${contestId}`);
      contest = result.contest;
      const now = Date.now();
      const start = contest.startTimeSeconds * 1000;
      const end = start + contest.durationSeconds * 1000;
      if (now < start) {
        status.textContent = `Starts ${new Date(start).toLocaleString()}`;
        window.setTimeout(update, Math.min(POLL_MS, Math.max(1000, start - now)));
        return;
      }
      if (now > end && history.length) {
        status.textContent = "Contest finished · final live estimate shown";
        return;
      }
      if (!handle) {
        status.textContent = "Sign in to Codeforces to start tracking";
        window.setTimeout(update, POLL_MS);
        return;
      }

      if (!ratings) {
        const rated = await api("user.ratedList", `contestId=${contestId}`);
        ratings = new Map(rated.map((user) => [user.handle.toLowerCase(), user.rating]));
      }
      const rows = result.rows
        .filter((row) => row.party.participantType === "CONTESTANT" && row.party.members?.length)
        .map((row) => ({
          handle: row.party.members[0].handle,
          rank: row.rank,
          score: row.points,
          penalty: row.penalty,
          rating: ratings.get(row.party.members[0].handle.toLowerCase()) || 0
        }))
        .sort((a, b) => a.rank - b.rank || b.score - a.score || a.penalty - b.penalty);
      const rank = rows.findIndex((row) => row.handle.toLowerCase() === handle.toLowerCase());
      if (rank < 0) throw new Error("Your handle is not in the public official standings yet.");

      const currentRating = rows[rank].rating;
      const delta = estimateDelta(rows, rank);
      const elapsed = Math.max(0, Math.min(contest.durationSeconds, Math.floor(now / 1000 - contest.startTimeSeconds)));
      if (!history.length) history.push({ elapsed: 0, rating: currentRating });
      const point = { elapsed, rating: currentRating + delta };
      if (history.at(-1)?.elapsed === elapsed) history[history.length - 1] = point;
      else history.push(point);
      if (history.length > 240) history.shift();
      chrome.storage.local.set({ [historyKey()]: history });
      $("#zenith-empty").hidden = history.length > 0;
      $("#zenith-current").textContent = `${currentRating + delta} predicted · ${delta >= 0 ? "+" : ""}${delta}`;
      $("#zenith-subtitle").textContent = `${handle} · estimated rating, updates each minute`;
      status.textContent = now >= end ? "Contest finished · final live estimate shown" : `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      drawChart(history, contest.durationSeconds);
      if (now < end) window.setTimeout(update, POLL_MS);
    } catch (error) {
      status.textContent = error.message;
      window.setTimeout(update, POLL_MS);
    } finally {
      busy = false;
    }
  }

  function getSignedInHandle() {
    const link = document.querySelector('#header a[href^="/profile/"]');
    return link ? decodeURIComponent(link.pathname.split("/").pop()) : "";
  }

  function historyKey() {
    return `zenith-history-${contestId}-${handle.toLowerCase()}`;
  }

  function estimateDelta(rows, userRank) {
    const target = rows[userRank];
    const rated = rows.filter((row) => row.rating > 0);
    if (!target.rating) return 0;
    const actualRank = target.rank || userRank + 1;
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
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(320, rect.width);
    const height = 360;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!points.length) return;

    const pad = { left: 55, right: 16, top: 18, bottom: 42 };
    let min = Math.floor((Math.min(...points.map((point) => point.rating)) - 20) / 10) * 10;
    let max = Math.ceil((Math.max(...points.map((point) => point.rating)) + 20) / 10) * 10;
    if (max - min < 50) { const center = (max + min) / 2; min = Math.floor((center - 25) / 10) * 10; max = min + 50; }
    const x = (seconds) => pad.left + seconds / Math.max(1, duration) * (width - pad.left - pad.right);
    const y = (rating) => pad.top + (max - rating) / (max - min) * (height - pad.top - pad.bottom);
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const steps = 4;
    for (let i = 0; i <= steps; i += 1) {
      const value = min + ((max - min) * i) / steps;
      const yy = y(value);
      ctx.strokeStyle = "#e6e6e6";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, yy); ctx.lineTo(width - pad.right, yy); ctx.stroke();
      ctx.fillStyle = "#444";
      ctx.fillText(String(Math.round(value)), pad.left - 9, yy);
    }
    ctx.strokeStyle = "#333";
    ctx.beginPath(); ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, height - pad.bottom); ctx.lineTo(width - pad.right, height - pad.bottom); ctx.stroke();
    const durationMinutes = Math.ceil(duration / 60);
    const tickCount = Math.min(6, Math.max(2, Math.floor((width - pad.left - pad.right) / 100)));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i <= tickCount; i += 1) {
      const minute = Math.round((durationMinutes * i) / tickCount);
      const xx = x(minute * 60);
      ctx.strokeStyle = "#333";
      ctx.beginPath(); ctx.moveTo(xx, height - pad.bottom); ctx.lineTo(xx, height - pad.bottom + 5); ctx.stroke();
      ctx.fillStyle = "#444"; ctx.fillText(String(minute), xx, height - pad.bottom + 9);
    }
    ctx.fillStyle = "#444";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText("Minutes", (pad.left + width - pad.right) / 2, height - 8);
    ctx.strokeStyle = "#171717";
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((point, index) => {
      const px = x(point.elapsed); const py = y(point.rating);
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    for (const point of points) {
      ctx.beginPath(); ctx.fillStyle = "#111"; ctx.arc(x(point.elapsed), y(point.rating), 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }
})();
