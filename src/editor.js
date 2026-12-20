// Zenith "Send to editor": reads a Codeforces problem (name, limits and sample tests) and sends it
// to your editor on this computer in Competitive Companion's format, through the background worker.
//   - on a problem page: a "Send to editor" button by the problem title
//   - on a contest's "Complete problemset" page (/contest/<id>/problems): "Send all to editor"
(() => {
  const Z = globalThis.Zenith;
  if (!Z || !Z.el) return;
  const el = Z.el;
  const onProblem = /^\/(?:contest|gym)\/\d+\/problem\/\w+|^\/problemset\/problem\/\d+\/\w+/.test(location.pathname);
  const onAll = /^\/(?:contest|gym)\/\d+\/problems\/?$/.test(location.pathname);
  if (!onProblem && !onAll) return;

  // Text of a sample <pre>. Codeforces wraps each input line in a div (test-example-line) on newer
  // problems and uses <br> on older ones.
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

  function limitValue(node) {
    if (!node) return null;
    const copy = node.cloneNode(true);
    copy.querySelector(".property-title")?.remove();
    return copy.textContent.trim();
  }

  // "2 seconds" -> 2000, "0.5 second" -> 500
  const timeMs = (text) => {
    const m = /([\d.]+)\s*second/i.exec(text || "");
    return m ? Math.round(parseFloat(m[1]) * 1000) : 1000;
  };
  // "256 megabytes" -> 256
  const memoryMb = (text) => {
    const m = /([\d.]+)\s*(mega|kilo|giga)?bytes?/i.exec(text || "");
    if (!m) return 256;
    const v = parseFloat(m[1]);
    return Math.round(/giga/i.test(m[2] || "") ? v * 1024 : /kilo/i.test(m[2] || "") ? v / 1024 : v);
  };

  function contestName() {
    const link = document.querySelector('#sidebar .rtable a[href^="/contest/"], #sidebar .rtable a[href^="/gym/"]');
    return link ? link.textContent.trim() : "";
  }

  // One problem statement -> Competitive Companion task.
  Z.parseProblem = function parseProblem(statement, url, group) {
    const title = statement.querySelector(".header .title")?.textContent.trim() || "Problem";
    const inputs = [...statement.querySelectorAll(".sample-test .input pre")];
    const outputs = [...statement.querySelectorAll(".sample-test .output pre")];
    const tests = inputs.map((pre, i) => ({ input: preText(pre), output: outputs[i] ? preText(outputs[i]) : "" }));
    const sectionTitles = [...statement.querySelectorAll(".section-title")].map((s) => s.textContent.trim().toLowerCase());
    const interactive = sectionTitles.includes("interaction") || /interactive problem/i.test(statement.textContent.slice(0, 4000));
    const fileIn = limitValue(statement.querySelector(".input-file"));
    const fileOut = limitValue(statement.querySelector(".output-file"));
    const useFile = (v) => v && !/standard/i.test(v);
    const taskClass = title.replace(/[^A-Za-z0-9]/g, "") || "Task";
    return {
      name: title,
      group: group ? `Codeforces - ${group}` : "Codeforces",
      url,
      interactive,
      memoryLimit: memoryMb(limitValue(statement.querySelector(".memory-limit"))),
      timeLimit: timeMs(limitValue(statement.querySelector(".time-limit"))),
      tests,
      testType: "single",
      input: useFile(fileIn) ? { type: "file", fileName: fileIn } : { type: "stdin" },
      output: useFile(fileOut) ? { type: "file", fileName: fileOut } : { type: "stdout" },
      languages: { java: { mainClass: "Main", taskClass } },
      batch: { id: "", size: 1 }
    };
  };

  function send(tasks, button, label) {
    const id = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    tasks.forEach((t) => { t.batch = { id, size: tasks.length }; });
    button.disabled = true;
    button.textContent = "Sending…";
    const done = (result) => {
      button.disabled = false;
      button.textContent = label;
      const ok = result?.ports?.length;
      status.textContent = ok
        ? `Sent ${tasks.length === 1 ? "" : `${tasks.length} problems `}to port ${result.ports.join(", ")}`
        : "No editor is listening. Start your editor's Competitive Companion receiver, then try again.";
      status.className = `zenith-editor-status ${ok ? "zenith-ok" : "zenith-warn"}`;
    };
    try { chrome.runtime.sendMessage({ type: "zenith-send-to-editor", tasks }, done); } catch (error) { done({ ports: [] }); }
  }

  const status = el("span", "zenith-editor-status");

  function addButton(where, label, collect) {
    const button = el("button", "zenith-editor-btn", label);
    button.type = "button";
    button.title = "Send the sample tests to your editor (Competitive Companion format)";
    button.addEventListener("click", () => send(collect(), button, label));
    const wrap = el("div", "zenith-editor");
    wrap.append(button, status);
    where(wrap);
  }

  // Register during initialization so the popup's "Send to cph" action never races Z.loadSettings().
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg?.type !== "zenith-popup-send-cph") return false;
      const group = contestName();
      const statements = onProblem
        ? [document.querySelector(".problem-statement")].filter(Boolean)
        : [...document.querySelectorAll(".problem-statement")];
      if (!statements.length) { reply({ ports: [] }); return false; }
      const id = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const tasks = onProblem
        ? [Z.parseProblem(statements[0], location.href, group)]
        : statements.map((s) => {
            const base = location.href.replace(/\/problems\/?(\?.*)?$/, "");
            const index = s.closest("[problemindex]")?.getAttribute("problemindex") || (s.querySelector(".header .title")?.textContent.trim().split(".")[0] ?? "");
            return Z.parseProblem(s, `${base}/problem/${index}`, group);
          });
      tasks.forEach((t) => { t.batch = { id, size: tasks.length }; });
      chrome.runtime.sendMessage({ type: "zenith-send-to-editor", tasks }, (res) => reply(res || { ports: [] }));
      return true;
    });
  } catch { /* ignore */ }

  Z.loadSettings().then((settings) => {
    if (!settings.sendToEditor) return;
    const group = contestName();
    if (onProblem) {
      const statement = document.querySelector(".problem-statement");
      if (!statement) return;
      addButton((w) => { const header = statement.querySelector(".header"); if (header) header.after(w); else statement.prepend(w); }, "Send to editor", () => [Z.parseProblem(statement, location.href, group)]);
    } else {
      const statements = [...document.querySelectorAll(".problem-statement")];
      if (!statements.length) return;
      const base = location.href.replace(/\/problems\/?(\?.*)?$/, "");
      const problemUrl = (s) => {
        const index = s.closest("[problemindex]")?.getAttribute("problemindex") || (s.querySelector(".header .title")?.textContent.trim().split(".")[0] ?? "");
        return `${base}/problem/${index}`;
      };
      addButton((w) => { const first = statements[0].closest("[problemindex]") || statements[0]; first.parentNode.insertBefore(w, first); }, `Send all ${statements.length} to editor`, () => statements.map((s) => Z.parseProblem(s, problemUrl(s), group)));
    }
  });
})();
