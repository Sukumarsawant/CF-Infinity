// Run on Codeforces: a code box under the problem statement that runs your code with Codeforces' own
// Custom Invocation (the "Custom test" tab) and shows the output right here. Nothing runs on Zenith's side:
// the code goes to Codeforces from your signed-in browser, exactly as the Custom test tab sends it.
(() => {
  const Z = globalThis.Zenith;
  const m = location.pathname.match(/^\/(contest|gym)\/(\d+)\/problem\/(\w+)/) || location.pathname.match(/^\/(problemset)\/problem\/(\d+)\/(\w+)/);
  if (!Z || !Z.el || !m) return;
  const el = Z.el;
  const problemKey = `${m[2]}-${m[3].toUpperCase()}`;
  const CODE_KEY = "zenith-run-code";
  const LANG_KEY = "zenith-run-lang";
  const LANGS_KEY = "zenith-run-langs";
  const customTestPage = m[1] === "problemset" ? "/problemset/customtest" : `/${m[1]}/${m[2]}/customtest`;
  // Used when the Custom test page can't be read; Codeforces' own ids.
  const FALLBACK_LANGS = [["89", "GNU G++20 13.2 (64 bit, winlibs)"], ["54", "GNU G++17 7.3.0"], ["91", "GNU G++23 14.2 (64 bit, msys2)"],
    ["43", "GNU GCC C11 5.1.0"], ["31", "Python 3.8.10"], ["70", "PyPy 3.10 (7.3.15, 64bit)"], ["87", "Java 21 64bit"], ["75", "Rust 1.75.0 (2021)"], ["32", "Go 1.22.2"]];
  let root = null;

  Z.loadSettings().then((s) => { if (s.customRun) start(); });
  Z.onSettingsChange((s) => { if (!s.customRun) { teardown(); } else if (!root) start(); });
  function teardown() {
    root?.remove(); root = null;

    document.documentElement.classList.remove("zenith-side");
  }
  const UI_KEY = "zenith-run-ui"; // { open, layout: "below" | "side", width }

  function preText(pre) {
    const lines = pre.querySelectorAll(".test-example-line");
    let text;
    if (lines.length) text = [...lines].map((l) => l.textContent).join("\n");
    else {
      const copy = pre.cloneNode(true);
      copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      text = copy.textContent;
    }
    text = text.replace(/\r/g, "").replace(/^\n+/, "");
    return text.endsWith("\n") ? text : `${text}\n`;
  }

  // Output matches when the tokens match, ignoring spacing and line ends, like most checkers.
  Z.sameOutput = (got, want) => {
    const a = String(got).trim().split(/\s+/), b = String(want).trim().split(/\s+/);
    return a.length === b.length && a.every((t, i) => t === b[i]);
  };

  const csrf = () => document.querySelector('meta[name="X-Csrf-Token"]')?.content || document.querySelector('input[name="csrf_token"]')?.value || "";
  const cookie = (name) => (document.cookie.split("; ").find((c) => c.startsWith(`${name}=`)) || "").slice(name.length + 1);
  // Codeforces' pages add _tta (worked out from the 39ce7 cookie), ftaa and bfaa to the forms they post.
  Z.tta = (value) => {
    let t = 0;
    for (let i = 0; i < value.length; i++) {
      t = (t + (i + 1) * (i + 2) * value.charCodeAt(i)) % 1009;
      if (i % 3 === 0) t++;
      if (i % 2 === 0) t *= 2;
      if (i > 0) t -= Math.floor(value.charCodeAt(Math.floor(i / 2)) / 2) * (t % 5);
      t = ((t % 1009) + 1009) % 1009;
    }
    return t;
  };
  const ftaa = (() => {
    try {
      let v = localStorage.getItem("zenith-ftaa");
      if (!v) { v = Array.from({ length: 18 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join(""); localStorage.setItem("zenith-ftaa", v); }
      return v;
    } catch { return "n/a"; }
  })();

  async function languages() {
    const saved = await Z.loadStore(LANGS_KEY);
    if (saved && Date.now() - saved.at < 24 * 3600_000 && saved.list?.length) return saved.list;
    try {
      const html = await (await fetch(customTestPage, { credentials: "include" })).text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const list = [...doc.querySelectorAll('select[name="programTypeId"] option')].map((o) => [o.value, o.textContent.trim()]).filter(([v]) => v);
      if (list.length) { Z.saveStore(LANGS_KEY, { at: Date.now(), list }); return list; }
    } catch { /* fall back below */ }
    return FALLBACK_LANGS;
  }

  async function post(fields) {
    const c = cookie("39ce7");
    const body = new URLSearchParams({ csrf_token: csrf(), ftaa, bfaa: "f1b3f18c715565b589b7823cda7448ce", communityCode: "", ...fields, _tta: String(c ? Z.tta(c) : 594) });
    const response = await fetch(`/data/customtest?csrf_token=${encodeURIComponent(csrf())}`, {
      method: "POST", credentials: "include", body: body.toString(),
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Csrf-Token": csrf(), "X-Requested-With": "XMLHttpRequest" }
    });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch {
      const err = new Error(/enter|login/i.test(text) && !/logout/i.test(text) ? "Sign in to Codeforces to run code." : "Codeforces didn't accept the run.");
      err.raw = `HTTP ${response.status}: ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)}`;
      throw err;
    }
    // Codeforces names field errors like "error__source"; surface the first one in plain words.
    const fieldError = Object.entries(data).find(([k, v]) => /error/i.test(k) && v && typeof v === "string");
    if (fieldError && data.customTestSubmitId == null) {
      const err = new Error(fieldError[1]);
      err.raw = JSON.stringify(data).slice(0, 300);
      throw err;
    }
    return data;
  }

  // The form Codeforces' own Submit page posts, built for this problem.
  Z.submitForm = ({ source, programTypeId }) => {
    const [, kind, id, index] = m;
    const action = kind === "problemset" ? "/problemset/submit" : `/${kind}/${id}/submit`;
    const c = cookie("39ce7");
    const fields = { csrf_token: csrf(), ftaa, bfaa: "f1b3f18c715565b589b7823cda7448ce", action: "submitSolutionFormSubmitted",
      programTypeId, source, tabSize: "4", sourceFile: "", _tta: String(c ? Z.tta(c) : 594),
      ...(kind === "problemset" ? { submittedProblemCode: `${id}${index.toUpperCase()}` } : { submittedProblemIndex: index.toUpperCase() }) };
    const form = document.createElement("form");
    form.method = "post";
    form.action = `${action}?csrf_token=${encodeURIComponent(csrf())}`;
    form.acceptCharset = "utf-8";
    form.hidden = true;
    for (const [k, v] of Object.entries(fields)) {
      const f = document.createElement(k === "source" ? "textarea" : "input");
      f.name = k;
      f.value = v;
      form.append(f);
    }
    document.body.append(form);
    return form;
  };

  // One run through Custom Invocation: send the code, then ask for the result until it is ready.
  // Stop ends the wait on this page; Codeforces still finishes the run on its side, which is harmless.
  const stopped = () => Object.assign(new Error("Stopped."), { stopped: true });
  Z.customRun = async function customRun({ source, input, programTypeId, stop = null, wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 40 }) {
    if (stop?.stopped) throw stopped();
    // The Custom test form names the code "sourceCode" (Codeforces says error__sourceCode when it's missing).
    const sent = await post({ action: "submitSourceCode", sourceCode: source, source, tabSize: "4", input, programTypeId });
    const id = sent.customTestSubmitId;
    if (id == null) {
      const err = new Error(sent.message || "Codeforces didn't start the run.");
      err.raw = JSON.stringify(sent).slice(0, 300);
      throw err;
    }
    for (let i = 0; i < tries; i++) {
      if (stop?.stopped) throw stopped();
      await wait(i ? 1000 : 600);
      if (stop?.stopped) throw stopped();
      const r = await post({ action: "getVerdict", customTestSubmitId: String(id) });
      if (typeof r.output === "string" || typeof r.stat === "string" || r.verdict) {
        return { output: r.output ?? "", stat: (r.stat || "").replace(/=+/g, "").trim(), verdict: r.verdict || "" };
      }
    }
    throw new Error("Codeforces is taking too long. Try again in a moment.");
  };

  async function start() {
    const statement = document.querySelector(".problem-statement");
    if (!statement) return;
    const samples = [...statement.querySelectorAll(".sample-test")].flatMap((block) => {
      const ins = [...block.querySelectorAll(".input pre")], outs = [...block.querySelectorAll(".output pre")];
      return ins.map((pre, i) => ({ input: preText(pre), output: outs[i] ? preText(outs[i]) : null }));
    });
    root = el("div", "roundbox zenith-run");
    const mine = root;
    const caption = el("div", "caption titled zenith-run-caption");
    caption.append(el("span", null, "→ Code editor"));
    const views = el("span", "zenith-run-views");
    // Layout icons like HackerRank's: a window split top and bottom, or left and right.
    const icon = (split) => {
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("width", "15"); svg.setAttribute("height", "15");
      svg.setAttribute("aria-hidden", "true");
      const box = document.createElementNS(NS, "rect");
      for (const [k, v] of Object.entries({ x: 1.5, y: 2.5, width: 13, height: 11, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.4 })) box.setAttribute(k, v);
      const half = document.createElementNS(NS, "rect");
      const h = split === "below" ? { x: 1.5, y: 8, width: 13, height: 5.5 } : { x: 8, y: 2.5, width: 6.5, height: 11 };
      for (const [k, v] of Object.entries({ ...h, fill: "currentColor", opacity: 0.55 })) half.setAttribute(k, v);
      svg.append(box, half);
      return svg;
    };
    const belowBtn = el("button", "zenith-run-view zenith-run-icon");
    const sideBtn = el("button", "zenith-run-view zenith-run-icon");
    belowBtn.append(icon("below")); sideBtn.append(icon("side"));
    belowBtn.setAttribute("aria-label", "Below"); sideBtn.setAttribute("aria-label", "Side by side");
    const closeBtn = el("button", "zenith-run-view zenith-run-min", "−");
    belowBtn.type = sideBtn.type = closeBtn.type = "button";
    belowBtn.title = "Below: editor under the problem";
    sideBtn.title = "Side by side: problem on the left, editor on the right";
    closeBtn.title = "Minimise";
    views.append(belowBtn, sideBtn, closeBtn);
    caption.append(views);
    const grip = el("div", "zenith-run-grip");
    grip.title = "Drag to resize";
    const inner = el("div", "zenith-run-inner");
    const head = el("div", "zenith-run-head");
    const lang = el("select", "zenith-run-lang");
    const runBtn = el("button", "zenith-run-btn", "Run");
    const allBtn = el("button", "zenith-run-btn", "Run all samples");
    const stopBtn = el("button", "zenith-run-btn zenith-run-stop", "Stop");
    const submitBtn = el("button", "zenith-run-btn zenith-run-submit", "Submit");
    submitBtn.title = "Submit this code to Codeforces for this problem";
    runBtn.type = allBtn.type = stopBtn.type = submitBtn.type = "button";
    stopBtn.hidden = true;
    stopBtn.title = "Stop waiting for this run";
    runBtn.title = "Run with the input below (Ctrl+Enter)";
    head.append(lang, runBtn, allBtn, stopBtn, submitBtn);
    const note = el("div", "zenith-run-note", "⚠ Run and Submit both go to Codeforces' own servers (Run uses Custom Invocation), so they can be slow or stop working when Codeforces is busy, such as during big contests.");
    const code = el("textarea", "zenith-run-code");
    code.spellcheck = false;
    code.placeholder = "Write or paste your code here";
    const ioRow = el("div", "zenith-run-io");
    const inCol = el("div"), outCol = el("div");
    const pick = el("select", "zenith-run-pick");
    samples.forEach((_, i) => pick.append(Object.assign(el("option", null, `Sample ${i + 1}`), { value: String(i) })));
    pick.append(Object.assign(el("option", null, "Custom input"), { value: "custom" }));
    const input = el("textarea", "zenith-run-input");
    input.spellcheck = false;
    inCol.append(el("div", "zenith-run-label", "Input "), input);
    inCol.firstChild.append(pick);
    const status = el("div", "zenith-run-status");
    const output = el("pre", "zenith-run-output");
    outCol.append(el("div", "zenith-run-label", "Output"), output, status);
    ioRow.append(inCol, outCol);
    const results = el("div", "zenith-run-results");
    inner.append(head, note, code, ioRow, results);
    root.append(grip, caption, inner);

    // Open/close and layout, like HackerRank: under the problem, or problem left and editor right.
    const ui = { open: true, layout: "below", width: 46, ...((await Z.loadStore(UI_KEY)) || {}) };
    if (root !== mine) return;
    // Minimise works like the live rating graph: the box stays where it is, showing only its title bar.
    const apply = () => {
      const side = ui.open && ui.layout === "side";
      root.classList.toggle("zenith-run-min-on", !ui.open);
      closeBtn.textContent = ui.open ? "−" : "+";
      closeBtn.title = ui.open ? "Minimise" : "Expand";
      closeBtn.setAttribute("aria-label", closeBtn.title);
      root.classList.toggle("zenith-run-side", side);
      document.documentElement.classList.toggle("zenith-side", side);
      document.documentElement.style.setProperty("--zenith-side-w", `${ui.width}vw`);
      belowBtn.classList.toggle("zenith-on", ui.layout === "below");
      sideBtn.classList.toggle("zenith-on", ui.layout === "side");
      if (side) { matchPageColours(); document.body.append(root); } else statement.after(root);
    };
    // The side panel floats over the page, so it takes the page's own background and text colour
    // (a dark theme extension or Codeforces' own) instead of guessing from the system theme.
    const matchPageColours = () => {
      const solid = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
      let bg = null;
      for (let n = statement; n && n.nodeType === 1; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (solid(c)) { bg = c; break; }
      }
      if (!bg) bg = solid(getComputedStyle(document.documentElement).backgroundColor) ? getComputedStyle(document.documentElement).backgroundColor : "#fff";
      root.style.setProperty("--zenith-side-bg", bg);
      root.style.setProperty("--zenith-side-fg", getComputedStyle(statement).color || "#000");
    };
    const save = () => { Z.saveStore(UI_KEY, { ...ui }); apply(); };
    belowBtn.addEventListener("click", () => { ui.layout = "below"; ui.open = true; save(); });
    sideBtn.addEventListener("click", () => { ui.layout = "side"; ui.open = true; save(); });
    closeBtn.addEventListener("click", () => { ui.open = !ui.open; save(); });
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const move = (ev) => { ui.width = Math.min(70, Math.max(25, ((window.innerWidth - ev.clientX) / window.innerWidth) * 100)); document.documentElement.style.setProperty("--zenith-side-w", `${ui.width}vw`); };
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); save(); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    apply();

    let custom = "";
    const showPick = () => { input.value = pick.value === "custom" ? custom : samples[Number(pick.value)]?.input || ""; };
    pick.addEventListener("change", showPick);
    input.addEventListener("input", () => { if (pick.value === "custom") custom = input.value; else { custom = input.value; pick.value = "custom"; } });
    showPick();

    const codes = (await Z.loadStore(CODE_KEY)) || {};
    code.value = codes[problemKey]?.source || "";
    let saveTimer = null;
    code.addEventListener("input", () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        const all = (await Z.loadStore(CODE_KEY)) || {};
        all[problemKey] = { source: code.value, at: Date.now() };
        // Keep the 200 most recent problems.
        const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
        for (const k of keys.slice(200)) delete all[k];
        Z.saveStore(CODE_KEY, all);
      }, 400);
    });
    code.addEventListener("keydown", (event) => {
      if (event.key === "Tab" && !event.shiftKey) {
        event.preventDefault();
        const { selectionStart: s, selectionEnd: e } = code;
        code.value = code.value.slice(0, s) + "    " + code.value.slice(e);
        code.selectionStart = code.selectionEnd = s + 4;
        code.dispatchEvent(new Event("input"));
      } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); runOne(); }
    });

    const list = await languages();
    if (root !== mine) return;
    for (const [v, name] of list) lang.append(Object.assign(el("option", null, name), { value: v }));
    const savedLang = await Z.loadStore(LANG_KEY);
    if (savedLang && list.some(([v]) => v === savedLang)) lang.value = savedLang;
    lang.addEventListener("change", () => Z.saveStore(LANG_KEY, lang.value));

    let stop = null;
    const busy = (on) => { runBtn.disabled = allBtn.disabled = on; stopBtn.hidden = !on; stop = on ? { stopped: false } : null; };
    stopBtn.addEventListener("click", () => { if (stop) stop.stopped = true; stopBtn.hidden = true; });
    async function runOne() {
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      busy(true);
      output.textContent = "";
      status.className = "zenith-run-status";
      status.textContent = "Running on Codeforces…";
      try {
        const r = await Z.customRun({ source: code.value, input: input.value, programTypeId: lang.value, stop });
        output.textContent = r.output;
        const want = pick.value !== "custom" ? samples[Number(pick.value)]?.output : null;
        const verdict = want == null ? "" : Z.sameOutput(r.output, want) ? " · matches the sample" : " · differs from the sample";
        status.textContent = `${r.stat || r.verdict || "Done"}${verdict}`;
        if (want != null) status.classList.add(Z.sameOutput(r.output, want) ? "zenith-ok" : "zenith-warn");
      } catch (error) {
        status.textContent = error.raw ? `${error.message}\nCodeforces replied: ${error.raw}` : error.message;
        if (!error.stopped) status.classList.add("zenith-warn");
      } finally { busy(false); }
    }
    async function runAll() {
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      busy(true);
      results.replaceChildren();
      try {
        for (let i = 0; i < samples.length; i++) {
          const row = el("div", "zenith-run-result", `Sample ${i + 1}: running…`);
          results.append(row);
          try {
            const r = await Z.customRun({ source: code.value, input: samples[i].input, programTypeId: lang.value, stop });
            const ok = samples[i].output != null && Z.sameOutput(r.output, samples[i].output);
            row.textContent = `Sample ${i + 1}: ${ok ? "✓ passed" : "✗ wrong answer"}${r.stat ? ` · ${r.stat.split("\n")[0]}` : ""}`;
            row.classList.add(ok ? "zenith-ok" : "zenith-warn");
            if (!ok) {
              const diff = el("pre", "zenith-run-output");
              diff.textContent = `Your output:\n${r.output}\nExpected:\n${samples[i].output ?? ""}`;
              row.append(diff);
            }
          } catch (error) {
            row.textContent = `Sample ${i + 1}: ${error.message}${error.raw ? ` (Codeforces replied: ${error.raw})` : ""}`;
            if (!error.stopped) row.classList.add("zenith-warn");
            break;
          }
        }
      } finally { busy(false); }
    }
    // Submit sends the same form as Codeforces' own Submit page, so the page goes to your submissions
    // afterwards, or back to the Submit page with Codeforces' message if something is wrong.
    submitBtn.addEventListener("click", () => {
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      if (!confirm(`Submit this code for problem ${m[3].toUpperCase()}?`)) return;
      Z.submitForm({ source: code.value, programTypeId: lang.value }).submit();
    });
    runBtn.addEventListener("click", runOne);
    allBtn.addEventListener("click", runAll);
    if (!samples.length) allBtn.hidden = true;
  }
})();
