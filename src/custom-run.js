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
  let themeWatch = null;
  let pendingOpen = false;
  let openEditorFn = null;

  let focusOn = true; // the "Focus mode for the side editor" setting
  const syncFocus = () => document.documentElement.classList.toggle("zenith-side-focus", focusOn && document.documentElement.classList.contains("zenith-side"));
  Z.loadSettings().then((s) => { focusOn = s.editorFocus; if (s.customRun || pendingOpen) start(); });
  Z.onSettingsChange((s) => { focusOn = s.editorFocus; syncFocus(); if (!s.customRun) { teardown(); } else if (!root) start(); });
  function teardown() {
    root?.remove(); root = null;
    openEditorFn = null;
    themeWatch?.disconnect();

    document.documentElement.classList.remove("zenith-side", "zenith-side-focus");
  }
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg?.type !== "zenith-popup-open-editor") return false;
      if (openEditorFn && root) {
        openEditorFn();
        reply({ ok: true, open: true });
      } else {
        pendingOpen = true;
        if (!root) start();
        reply({ ok: true, pending: true });
      }
      return false;
    });
  } catch { /* ignore */ }
  const NOTE_KEY = "zenith-run-note-dismissed";
  const UI_KEY = "zenith-run-ui"; // { open, layout: "below" | "side", width }
  const FONT_KEY = "zenith-run-font";
  const WRAP_KEY = "zenith-run-wrap";
  const TESTS_KEY = "zenith-run-tests";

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


  // ---- Language families and starter templates for the editor ----
  const familyOf = (name = "") => /python|pypy/i.test(name) ? "py" : /java|kotlin|scala|c#|\.net|mono/i.test(name) ? "java" : /rust/i.test(name) ? "rust" : /\bgo\b|golang/i.test(name) ? "go" : "cpp";
  const DEFAULT_TEMPLATES = {
    cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    \n    return 0;\n}\n",
    py: "import sys\ninput = sys.stdin.readline\n\ndef main():\n    pass\n\nmain()\n",
    java: "import java.util.*;\nimport java.io.*;\n\npublic class Main {\n    public static void main(String[] args) throws IOException {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        \n    }\n}\n",
    rust: "use std::io::{self, Read};\n\nfn main() {\n    let mut s = String::new();\n    io::stdin().read_to_string(&mut s).unwrap();\n    let mut it = s.split_ascii_whitespace();\n    \n}\n",
    go: "package main\n\nimport (\n\t\"bufio\"\n\t\"fmt\"\n\t\"os\"\n)\n\nfunc main() {\n\tin := bufio.NewReader(os.Stdin)\n\t_ = fmt.Fprint\n\t_ = in\n}\n"
  };
  // Editor colour themes (the colours themselves are in styles.css). "auto" follows the page's light or dark.
  const THEMES = [["auto", "Auto (follows page)"], ["vs-dark", "VS Code Dark+"], ["vs-light", "VS Code Light+"], ["monokai", "Monokai"], ["dracula", "Dracula"],
    ["one-dark", "One Dark"], ["github-dark", "GitHub Dark"], ["github-light", "GitHub Light"], ["solarized-dark", "Solarized Dark"], ["solarized-light", "Solarized Light"],
    ["nord", "Nord"], ["tokyo-night", "Tokyo Night"], ["gruvbox-dark", "Gruvbox Dark"], ["night-owl", "Night Owl"]];
  const THEME_KEY = "zenith-run-theme";
  // Whole-editor looks: "default" is CF Infinity's own; the others restyle toolbar, buttons, fonts and colours.
  const STYLES = [["default", "CF Infinity"], ["leetcode", "LeetCode"], ["codechef", "CodeChef"]];
  const STYLE_KEY = "zenith-run-style";
  const TPL_KEY = "zenith-run-templates"; // { auto: bool, text: { [languageId]: source } }

  const csrf = () => document.querySelector('meta[name="X-Csrf-Token"]')?.content || document.querySelector('input[name="csrf_token"]')?.value || "";
  const cookie = (name) => (document.cookie.split("; ").find((c) => c.startsWith(`${name}=`)) || "").slice(name.length + 1);
  // Cloudflare's "Just a moment..." check. A background request can't pass it; only a page you open can.
  // Cloudflare marks these replies with the cf-mitigated: challenge header; the page text is the fallback.
  const isChallenge = (response, text) => response.headers.get("cf-mitigated") === "challenge" ||
    ((response.status === 403 || response.status === 503) && /just a moment|cf[-_]chl|challenge-platform|cf-turnstile/i.test(text));
  // The first time, passing the check on a page usually fixes it. If it shows again soon after, Codeforces is
  // checking these runs themselves, so point to its own Custom test page or a later try instead.
  let lastChallengeAt = 0;
  const challengeError = () => {
    const again = Date.now() - lastChallengeAt < 10 * 60_000;
    lastChallengeAt = Date.now();
    return Object.assign(new Error(again
      ? "Codeforces is still showing its security check for runs. Run the code on Codeforces' own Custom test page, or try again in a few minutes."
      : "Codeforces is showing its \"Just a moment...\" security check, so it didn't take the run. Open or reload a Codeforces page, wait until the check passes, then press Run again."),
    { challenge: true, again });
  };
  // Readable text of an HTML reply: style and script blocks dropped, so no CSS ends up in the message.
  const replyText = (text) => {
    try {
      const doc = new DOMParser().parseFromString(text, "text/html");
      doc.querySelectorAll("style, script, noscript, svg").forEach((n) => n.remove());
      return (doc.body?.textContent || doc.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
    } catch { return ""; }
  };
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
      const page = await fetch(customTestPage, { credentials: "include" });
      const html = await page.text();
      if (isChallenge(page, html)) return FALLBACK_LANGS;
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
      if (isChallenge(response, text)) throw challengeError();
      // Signed out: say so plainly, without the sign-in page's menu text.
      if (/enter|login/i.test(text) && !/logout/i.test(text)) throw new Error("Sign in to Codeforces to run code.");
      const err = new Error("Codeforces didn't accept the run.");
      const said = replyText(text);
      err.raw = `HTTP ${response.status}${said ? `: ${said}` : ""}`;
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
    // Codeforces' own Submit form is multipart with an (empty) file field; a plain form body gets "400 Bad Request".
    form.enctype = "multipart/form-data";
    form.hidden = true;
    for (const [k, v] of Object.entries(fields)) {
      const f = document.createElement(k === "source" ? "textarea" : "input");
      f.name = k;
      if (k === "sourceFile") f.type = "file"; else f.value = v;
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
    const bar = el("div", "zenith-run-bar");
    const lang = el("select", "zenith-run-lang");
    // Small icon buttons keep the toolbar clean; each says what it does when you hover.
    const iconBtn = (glyph, label) => { const b = el("button", "zenith-run-tool zenith-run-iconbtn", glyph); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); return b; };
    const tplBtn = iconBtn("{ }", "Template: starter code for new problems");
    const resetBtn = iconBtn("↺", "Reset: put the template back in the editor");
    const gearBtn = iconBtn("⚙", "Editor settings: look and colour theme");
    const themeSel = el("select", "zenith-run-theme");
    themeSel.title = "Editor colour theme";
    themeSel.setAttribute("aria-label", "Editor colour theme");
    for (const [id, name] of THEMES) themeSel.append(Object.assign(el("option", null, name), { value: id }));
    const styleSel = el("select", "zenith-run-theme");
    styleSel.title = "Editor look";
    styleSel.setAttribute("aria-label", "Editor look");
    for (const [id, name] of STYLES) styleSel.append(Object.assign(el("option", null, name), { value: id }));
    // Editor settings popover: the look of the whole editor (like LeetCode or CodeChef) and its colours.
    const setPanel = el("div", "zenith-tpl zenith-ed-set");
    setPanel.hidden = true;
    const setRow = (label, control) => { const r = el("label", "zenith-ed-setrow"); r.append(el("span", null, label), control); return r; };
    setPanel.append(el("div", "zenith-tpl-title", "Editor settings"), setRow("Look", styleSel), setRow("Colour theme", themeSel),
      el("div", "zenith-run-note-text", "A look changes the whole editor to match that site. A colour theme only changes the code colours."));
    const runBtn = el("button", "zenith-run-btn zenith-run-go", "▶ Run");
    const allBtn = el("button", "zenith-run-btn", "Run all samples");
    const stopBtn = el("button", "zenith-run-btn zenith-run-stop", "Stop");
    const submitBtn = el("button", "zenith-run-btn zenith-run-submit", "Submit");
    submitBtn.title = "Submit this code to Codeforces for this problem";
    runBtn.type = allBtn.type = stopBtn.type = submitBtn.type = "button";
    stopBtn.hidden = true;
    stopBtn.title = "Stop waiting for this run";
    runBtn.title = "Run with the input below (Ctrl+Enter)";
    const spacer = el("span", "zenith-run-spacer");
    bar.append(lang, tplBtn, resetBtn, gearBtn, spacer, stopBtn, runBtn, allBtn, submitBtn);

    // Template panel: the starter code for the chosen language, and whether new problems start with it.
    const tplPanel = el("div", "zenith-tpl");
    tplPanel.hidden = true;
    const tplTitle = el("div", "zenith-tpl-title");
    const tplText = el("textarea", "zenith-tpl-text");
    tplText.spellcheck = false;
    tplText.wrap = "off";
    const tplAutoLabel = el("label", "zenith-tpl-auto");
    const tplAuto = el("input");
    tplAuto.type = "checkbox";
    tplAutoLabel.append(tplAuto, " Start new problems with this template");
    const tplActions = el("div", "zenith-tpl-actions");
    const tplSave = el("button", "zenith-run-btn", "Save template");
    const tplInsert = el("button", "zenith-run-btn", "Insert into editor");
    const tplReset = el("button", "zenith-run-btn", "Reset to default");
    tplSave.type = tplInsert.type = tplReset.type = "button";
    const tplMsg = el("span", "zenith-tpl-msg");
    tplActions.append(tplSave, tplInsert, tplReset, tplMsg);
    tplPanel.append(tplTitle, tplText, tplAutoLabel, tplActions);

    // A one-time heads-up: closing it keeps it closed.
    const note = el("div", "zenith-run-note");
    const noteClose = el("button", "zenith-run-note-x", "×");
    noteClose.type = "button";
    noteClose.title = "Don't show this again";
    noteClose.setAttribute("aria-label", "Dismiss");
    note.append(el("span", null, "⚠ Run and Submit use Codeforces' own servers, so they can be slow when Codeforces is busy."), noteClose);
    noteClose.addEventListener("click", () => { note.remove(); Z.saveStore(NOTE_KEY, true); });
    // The editor itself is CodeMirror (src/vendor/codemirror.js), with the text size kept between visits.
    const editor = el("div", "zenith-ed");
    let runNow = () => {};
    let fontSize = Number(await Z.loadStore(FONT_KEY)) || 13;
    const setFont = (size) => {
      fontSize = Math.min(28, Math.max(10, size));
      editor.style.setProperty("--ed-size", `${fontSize}px`);
      sizeLabel.textContent = `${fontSize}px`;
    };
    const zoom = (step) => { setFont(step ? fontSize + step : 13); Z.saveStore(FONT_KEY, fontSize); code.setSize(fontSize); };
    const code = ZenithCM.create({ parent: editor, hint: "Write or paste your code here", onRun: () => runNow(), onZoom: zoom });
    const sizeLabel = el("span", "zenith-ed-size");
    const smaller = iconBtn("A−", "Smaller text (Ctrl −, or Ctrl + mouse wheel)");
    const bigger = iconBtn("A+", "Bigger text (Ctrl +, or Ctrl + mouse wheel)");
    smaller.addEventListener("click", () => zoom(-1));
    bigger.addEventListener("click", () => zoom(1));
    spacer.before(smaller, sizeLabel, bigger);
    setFont(fontSize);
    code.setSize(fontSize);
    const wrapBox = el("input");
    wrapBox.type = "checkbox";
    wrapBox.checked = !!(await Z.loadStore(WRAP_KEY));
    code.setWrap(wrapBox.checked);
    wrapBox.addEventListener("change", () => { code.setWrap(wrapBox.checked); Z.saveStore(WRAP_KEY, wrapBox.checked); });
    setPanel.append(setRow("Wrap long lines", wrapBox),
      el("div", "zenith-run-note-text", "Shortcuts: Ctrl+/ comment, Alt+↑↓ move line, Shift+Alt+↑↓ copy line, Ctrl+D next match, Ctrl+Shift+K delete line, Ctrl+F find, Ctrl+Space suggestions."));
    if (root !== mine) return;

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
    // Input, output and results together, so they can be put away and the editor gets the room.
    const tests = el("div", "zenith-run-tests");
    tests.append(ioRow, results);
    const testsBtn = el("button", "zenith-run-tool");
    testsBtn.type = "button";
    const showTests = (on) => {
      tests.hidden = !on;
      testsBtn.textContent = on ? "Hide tests ▾" : "Show tests ▴";
    };
    testsBtn.addEventListener("click", () => { showTests(tests.hidden); Z.saveStore(TESTS_KEY, !tests.hidden); });
    spacer.before(testsBtn);
    showTests((await Z.loadStore(TESTS_KEY)) !== false);
    if (root !== mine) return;
    inner.append(bar, setPanel, tplPanel, editor, note, tests);
    root.append(grip, caption, inner);

    // Open/close and layout, like HackerRank: under the problem, or problem left and editor right.
    const ui = { open: true, layout: "below", width: 46, ...((await Z.loadStore(UI_KEY)) || {}) };
    if (root !== mine) return;
    if (await Z.loadStore(NOTE_KEY)) note.remove();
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
      syncFocus();
      document.documentElement.style.setProperty("--zenith-side-w", `${ui.width}vw`);
      belowBtn.classList.toggle("zenith-on", ui.layout === "below");
      sideBtn.classList.toggle("zenith-on", ui.layout === "side");
      if (side) { matchPageColours(); document.body.append(root); } else statement.after(root);
    };
    // The side panel floats over the page, so it takes the page's own background and text colour
    // (a dark theme extension or Codeforces' own) instead of guessing from the system theme.
    const matchPageColours = () => {
      // CF Infinity's own dark mode: use its palette, so the panel follows the ☾ switch exactly.
      if (document.documentElement.classList.contains("zenith-dark")) {
        root.style.setProperty("--zenith-side-bg", "#181a1b");
        root.style.setProperty("--zenith-side-fg", "#e8e6e3");
        return;
      }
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
    openEditorFn = () => {
      ui.open = true;
      save();
      root?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    if (pendingOpen) {
      pendingOpen = false;
      openEditorFn();
    }
    // Flipping dark / light while the editor is at the side: recolour the panel once the page has switched.
    let wasDark = document.documentElement.classList.contains("zenith-dark");
    themeWatch?.disconnect();
    themeWatch = new MutationObserver(() => {
      const dark = document.documentElement.classList.contains("zenith-dark");
      if (dark === wasDark) return;
      wasDark = dark;
      if (root === mine && ui.open && ui.layout === "side") for (const ms of [0, 200, 700]) setTimeout(matchPageColours, ms);
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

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
    runNow = () => { if (!runBtn.disabled) runOne(); };

    const list = await languages();
    if (root !== mine) return;
    for (const [v, name] of list) lang.append(Object.assign(el("option", null, name), { value: v }));
    const savedLang = await Z.loadStore(LANG_KEY);
    if (savedLang && list.some(([v]) => v === savedLang)) lang.value = savedLang;

    // Templates: your own per language, or a small default for C++, Python, Java, Rust and Go.
    const tpl = { auto: true, text: {}, ...((await Z.loadStore(TPL_KEY)) || {}) };
    if (root !== mine) return;
    const langName = () => lang.selectedOptions[0]?.textContent || "";
    const templateFor = (id) => tpl.text[id] ?? DEFAULT_TEMPLATES[familyOf(list.find(([v]) => v === id)?.[1])] ?? "";
    let lastTemplate = "";
    const showTemplate = () => {
      tplTitle.textContent = `Template for ${langName()}`;
      tplText.value = templateFor(lang.value);
      tplAuto.checked = tpl.auto;
    };
    // A new problem (no code saved yet) starts from the template; it is only saved once you type.
    const useTemplate = () => { code.value = lastTemplate = templateFor(lang.value); };
    code.setFamily(familyOf(langName()));
    if (!code.value.trim() && tpl.auto) useTemplate();
    showTemplate();
    lang.addEventListener("change", () => {
      Z.saveStore(LANG_KEY, lang.value);
      code.setFamily(familyOf(langName()));
      // Swap the template along with the language, but never over code you wrote.
      if (tpl.auto && (!code.value.trim() || code.value === lastTemplate)) useTemplate();
      showTemplate();
    });
    tplBtn.addEventListener("click", () => { tplPanel.hidden = !tplPanel.hidden; tplBtn.classList.toggle("zenith-on", !tplPanel.hidden); tplMsg.textContent = ""; });
    tplSave.addEventListener("click", () => {
      tpl.auto = tplAuto.checked;
      tpl.text[lang.value] = tplText.value;
      Z.saveStore(TPL_KEY, tpl);
      tplMsg.textContent = "Saved";
    });
    tplReset.addEventListener("click", () => {
      delete tpl.text[lang.value];
      Z.saveStore(TPL_KEY, tpl);
      showTemplate();
      tplMsg.textContent = "Back to the default";
    });
    tplInsert.addEventListener("click", () => {
      if (code.value.trim() && code.value !== lastTemplate && !confirm("Replace the code in the editor with this template?")) return;
      code.value = lastTemplate = tplText.value;
      code.dispatchEvent(new Event("input"));
      code.focus();
    });
    tplAuto.addEventListener("change", () => { tpl.auto = tplAuto.checked; Z.saveStore(TPL_KEY, tpl); });
    resetBtn.addEventListener("click", () => {
      if (code.value.trim() && code.value !== lastTemplate && !confirm("Replace your code with the template?")) return;
      code.value = lastTemplate = templateFor(lang.value);
      code.dispatchEvent(new Event("input"));
      code.focus();
    });
    const applyTheme = (id) => { if (id && id !== "auto") editor.dataset.theme = id; else delete editor.dataset.theme; };
    const savedTheme = await Z.loadStore(THEME_KEY);
    if (root !== mine) return;
    if (THEMES.some(([id]) => id === savedTheme)) themeSel.value = savedTheme;
    applyTheme(themeSel.value);
    themeSel.addEventListener("change", () => { applyTheme(themeSel.value); Z.saveStore(THEME_KEY, themeSel.value); });
    const applyStyle = (id) => { if (id && id !== "default") root.dataset.edstyle = id; else delete root.dataset.edstyle; };
    const savedStyle = await Z.loadStore(STYLE_KEY);
    if (root !== mine) return;
    if (STYLES.some(([id]) => id === savedStyle)) styleSel.value = savedStyle;
    applyStyle(styleSel.value);
    styleSel.addEventListener("change", () => { applyStyle(styleSel.value); Z.saveStore(STYLE_KEY, styleSel.value); });
    gearBtn.addEventListener("click", () => { setPanel.hidden = !setPanel.hidden; gearBtn.classList.toggle("zenith-on", !setPanel.hidden); });

    let stop = null;
    const busy = (on) => { runBtn.disabled = allBtn.disabled = on; stopBtn.hidden = !on; stop = on ? { stopped: false } : null; };
    stopBtn.addEventListener("click", () => { if (stop) stop.stopped = true; stopBtn.hidden = true; });
    // Under a "Just a moment" message: a link that opens Codeforces' Custom test page in a new tab to pass the check.
    const checkLink = (again) => {
      const a = el("a", "zenith-verdict-link", again ? "Open Codeforces' Custom test page →" : "Open Codeforces to pass the check →");
      a.href = customTestPage; a.target = "_blank"; a.rel = "noopener";
      return a;
    };
    async function runOne() {
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      busy(true);
      showTests(true);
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
        if (error.challenge) status.append(document.createElement("br"), checkLink(error.again));
        if (!error.stopped) status.classList.add("zenith-warn");
      } finally { busy(false); }
    }
    async function runAll() {
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      busy(true);
      showTests(true);
      results.replaceChildren();
      try {
        for (let i = 0; i < samples.length; i++) {
          const row = el("div", "zenith-run-result", `Sample ${i + 1}: running…`);
          results.append(row);
          try {
            const r = await Z.customRun({ source: code.value, input: samples[i].input, programTypeId: lang.value, stop });
            const ok = samples[i].output != null && Z.sameOutput(r.output, samples[i].output);
            row.textContent = "";
            row.classList.add(ok ? "zenith-ok" : "zenith-warn");
            row.append(el("span", "zenith-run-name", `Sample ${i + 1}`), el("span", "zenith-run-pill", ok ? "Passed" : "Wrong answer"), el("span", "zenith-run-time", r.stat ? r.stat.split("\n")[0] : ""));
            if (!ok) {
              const diff = el("pre", "zenith-run-output");
              diff.textContent = `Your output:\n${r.output}\nExpected:\n${samples[i].output ?? ""}`;
              row.append(diff);
            }
          } catch (error) {
            row.textContent = `Sample ${i + 1}: ${error.message}${error.raw ? ` (Codeforces replied: ${error.raw})` : ""}`;
            if (error.challenge) row.append(" ", checkLink(error.again));
            if (!error.stopped) row.classList.add("zenith-warn");
            break;
          }
        }
      } finally { busy(false); }
    }
    // Submit posts the same form as Codeforces' own Submit page, but from here, so the page stays put.
    // Then it asks the API for that submission until the judge is done and shows the verdict below.
    const VERDICTS = { OK: "Accepted", WRONG_ANSWER: "Wrong answer", TIME_LIMIT_EXCEEDED: "Time limit exceeded", MEMORY_LIMIT_EXCEEDED: "Memory limit exceeded",
      RUNTIME_ERROR: "Runtime error", COMPILATION_ERROR: "Compilation error", IDLENESS_LIMIT_EXCEEDED: "Idleness limit exceeded", PRESENTATION_ERROR: "Presentation error",
      CHALLENGED: "Hacked", SKIPPED: "Skipped", REJECTED: "Rejected", FAILED: "Judgement failed", PARTIAL: "Partial result", CRASHED: "Judge crashed", INPUT_PREPARATION_CRASHED: "Judge crashed" };
    function showVerdict(kind, title, detail, link) {
      const box = el("div", `zenith-verdict zenith-verdict-${kind}`);
      box.append(el("div", "zenith-verdict-title", title));
      if (detail) box.append(el("div", "zenith-verdict-detail", detail));
      if (link) { const a = el("a", "zenith-verdict-link", link.text); a.href = link.href; box.append(a); }
      results.replaceChildren(box);
      showTests(true);
    }
    let submitting = false;
    submitBtn.addEventListener("click", async () => {
      if (submitting) return;
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      if (!confirm(`Submit this code for problem ${m[3].toUpperCase()}?`)) return;
      submitting = true;
      submitBtn.disabled = true;
      const form = Z.submitForm({ source: code.value, programTypeId: lang.value });
      const handle = Z.signedInHandle();
      let sentTo = "";
      try {
        if (!handle) throw Object.assign(new Error("fallback"), { fallback: true });
        showVerdict("wait", "Submitting…", "");
        const response = await fetch(form.action, { method: "POST", credentials: "include", body: new FormData(form) });
        if (response.status >= 400 && isChallenge(response, await response.clone().text())) {
          showVerdict("bad", "Codeforces is showing its security check", "Nothing was submitted. Open the Submit page, wait until the \"Just a moment...\" check passes, then submit again.", { href: form.action.split("?")[0], text: "Open Submit page →" });
          return;
        }
        if (response.status >= 400) { showVerdict("bad", "Codeforces didn't accept it", `It replied HTTP ${response.status}. Nothing was submitted; try the Submit page.`, { href: form.action.split("?")[0], text: "Open Submit page →" }); return; }
        sentTo = response.url;
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const subId = (html.match(/data-submission-id="(\d+)"/) || [])[1];
        if (!subId) {
          // Back on the Submit page: Codeforces said no (same code twice, too soon, not registered...).
          const said = [...doc.querySelectorAll(".error, span.error")].map((n) => n.textContent.trim()).filter(Boolean).join(" ");
          if (said) { showVerdict("bad", "Codeforces didn't accept it", said); return; }
          location.href = response.url;
          return;
        }
        const started = Date.now();
        for (;;) {
          let sub = null;
          try { sub = (await Z.cfApi("user.status", { handle, from: 1, count: 6 })).find((x) => String(x.id) === subId); } catch { /* try again */ }
          const link = { href: `/contest/${sub?.contestId || m[2]}/submission/${subId}`, text: "View submission →" };
          if (sub && sub.verdict && sub.verdict !== "TESTING") {
            const name = VERDICTS[sub.verdict] || sub.verdict;
            const ok = sub.verdict === "OK";
            const bits = [];
            if (!ok && sub.verdict !== "COMPILATION_ERROR") bits.push(`on test ${sub.passedTestCount + 1}`);
            if (ok) bits.push(`all ${sub.passedTestCount} tests passed`);
            bits.push(`${sub.timeMillis} ms`, `${Math.round(sub.memoryBytes / 1024)} KB`);
            showVerdict(ok ? "ok" : "bad", name, bits.join(" · "), link);
            if (ok) document.dispatchEvent(new CustomEvent("zenith-solved", { detail: sub.creationTimeSeconds * 1000 }));
            return;
          }
          const n = sub ? sub.passedTestCount + 1 : 1;
          showVerdict("wait", sub && sub.verdict === "TESTING" ? `Running on test ${n}…` : "In queue…", "Judging on Codeforces", link);
          if (Date.now() - started > 240_000) { showVerdict("wait", "Still being judged", "It is taking long. Codeforces will finish it; check the submission page.", link); return; }
          await new Promise((r) => setTimeout(r, 1200));
        }
      } catch (error) {
        // Anything unexpected before the code was sent: do it the plain way, like before, so a submit is never lost.
        // If it was already sent, don't send it twice: just open the submissions page.
        if (sentTo) location.href = sentTo; else { form.submit(); return; }
      } finally { if (sentTo || !submitting) form.remove(); submitting = false; submitBtn.disabled = false; }
    });
    runBtn.addEventListener("click", runOne);
    allBtn.addEventListener("click", runAll);
    if (!samples.length) allBtn.hidden = true;
  }
})();
