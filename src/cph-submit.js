// CPH Submit content script: runs on Codeforces submit pages, retrieves any pending
// submission triggered from a local editor (CPH) via background.js, fills problem/language/code,
// and submits so Codeforces navigates to the submission status page.
(() => {
  const showNotice = (form, text) => {
    if (!form || !text) return;
    const box = document.createElement("div");
    box.style.cssText = "margin:8px 0;padding:8px 12px;border:1px solid #d97706;border-radius:4px;background:#fffbeb;color:#92400e;font-size:13px;";
    box.textContent = text;
    form.parentNode?.insertBefore(box, form);
  };

  const applySubmit = (submit) => {
    if (!submit || typeof submit.sourceCode !== "string") return;

    const form = document.querySelector("form.submit-form") || document.querySelector('form[action*="submit"]');
    const languageEl = document.querySelector('select[name="programTypeId"]');
    const sourceCodeEl = document.getElementById("sourceCodeTextarea") || document.querySelector('textarea[name="source"]');
    const submitBtn = form?.querySelector(".submit") || document.querySelector(".submit");
    if (!languageEl || !sourceCodeEl || !submitBtn) return;

    // If Codeforces' Ace editor is active, switch to the plain textarea so Codeforces' submit
    // handler does not overwrite sourceCodeTextarea with an empty Ace buffer.
    const toggleEditor = document.getElementById("toggleEditorCheckbox");
    if (toggleEditor && !toggleEditor.checked && document.getElementById("editor")) {
      toggleEditor.click();
    }

    sourceCodeEl.value = submit.sourceCode;
    sourceCodeEl.dispatchEvent(new Event("input", { bubbles: true }));
    sourceCodeEl.dispatchEvent(new Event("change", { bubbles: true }));

    const wantedLang = String(submit.languageId ?? "");
    const langOption = [...languageEl.options].find((o) => o.value === wantedLang);
    let langOk = false;
    if (langOption) {
      languageEl.value = langOption.value;
      languageEl.dispatchEvent(new Event("change", { bubbles: true }));
      langOk = true;
    }

    let problemOk = !submit.unresolved;
    if (submit.unresolved) {
      // Unresolved problem URL: never guess submittedProblemCode or auto-submit.
    } else if (submit.submitByIndex) {
      const problemIndexEl = document.querySelector('select[name="submittedProblemIndex"]');
      if (problemIndexEl) {
        const wantedIdx = String(submit.problemIndex || "").trim();
        const opt = wantedIdx
          ? [...problemIndexEl.options].find((o) => o.value === wantedIdx) ||
            [...problemIndexEl.options].find((o) => o.value.toLowerCase() === wantedIdx.toLowerCase())
          : null;
        if (opt) {
          problemIndexEl.value = opt.value;
          problemIndexEl.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          problemOk = false;
        }
      }
    } else {
      const problemCodeEl = document.querySelector('input[name="submittedProblemCode"]');
      if (problemCodeEl && !problemCodeEl.value.trim()) {
        if (submit.problemName) {
          problemCodeEl.value = submit.problemName;
          problemCodeEl.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
          problemOk = false;
        }
      }
    }

    if (!langOk) {
      showNotice(form, `CF Infinity: Compiler ID ${wantedLang} is not available here. Choose a language and click Submit.`);
      languageEl.focus();
      return;
    }
    if (!problemOk) {
      showNotice(form, "CF Infinity: Could not match the problem automatically. Choose the problem and click Submit.");
      return;
    }

    submitBtn.disabled = false;
    submitBtn.click();
  };

  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    try {
      chrome.runtime.sendMessage({ type: "zenith-cph-take-submit" }, (response) => {
        if (chrome.runtime.lastError) return;
        if (response?.submit) applySubmit(response.submit);
      });
    } catch { /* ignore */ }
  }

  if (typeof module !== "undefined") module.exports = { applySubmit };
})();
