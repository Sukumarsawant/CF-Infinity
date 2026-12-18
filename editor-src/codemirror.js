// The code editor: CodeMirror 6 behind the small interface custom-run.js uses (value, focus, "input").
// Built into src/vendor/codemirror.js (see editor-src/README.md); edit this file, not the built one.
import { EditorState, Compartment, Prec } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { indentWithTab } from "@codemirror/commands";
import { autocompletion, snippetCompletion, completeAnyWord, ifNotIn } from "@codemirror/autocomplete";
import { indentUnit, HighlightStyle, syntaxHighlighting, StreamLanguage } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";

const words = (s) => s.split(" ");

// Rust and Go: simple colouring without another package.
function simple(keywords, types) {
  const kw = new Set(words(keywords)), ty = new Set(words(types));
  return StreamLanguage.define({
    startState: () => ({ block: false }),
    token(stream, state) {
      if (state.block) { if (stream.match(/^.*?\*\//)) state.block = false; else stream.skipToEnd(); return "comment"; }
      if (stream.eatSpace()) return null;
      if (stream.match("//")) { stream.skipToEnd(); return "comment"; }
      if (stream.match("/*")) { state.block = true; return "comment"; }
      if (stream.match(/^"(?:\\.|[^"\\])*"?/) || stream.match(/^'(?:\\.|[^'\\])'/) || stream.match(/^`[^`]*`?/)) return "string";
      if (stream.match(/^\d[\w.]*/)) return "number";
      const id = stream.match(/^[A-Za-z_]\w*/);
      if (id) return kw.has(id[0]) ? "keyword" : ty.has(id[0]) ? "typeName" : null;
      stream.next();
      return null;
    },
    languageData: { commentTokens: { line: "//", block: { open: "/*", close: "*/" } } }
  });
}

const LANGS = {
  cpp: {
    support: () => cpp(),
    keywords: words("auto bool break case char class const constexpr continue default delete do double else enum false float for if inline int long namespace new nullptr operator private public return short signed sizeof static struct switch template this true typedef typename unsigned using virtual void while"),
    library: words("vector string map set multiset multimap pair queue stack deque priority_queue bitset array unordered_map unordered_set cin cout endl sort stable_sort reverse unique lower_bound upper_bound binary_search next_permutation max_element min_element accumulate iota fill memset swap max min abs gcd lcm __gcd __builtin_popcount __builtin_popcountll __builtin_ctz __builtin_clz make_pair to_string stoi stoll getline size_t greater"),
    snippets: [
      snippetCompletion("for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}", { label: "for", detail: "loop", type: "snippet" }),
      snippetCompletion("while (${t}--) {\n\t${}\n}", { label: "while", detail: "tests", type: "snippet" }),
      snippetCompletion("vector<${int}> ${a}(${n});", { label: "vector", detail: "declare", type: "snippet" }),
      snippetCompletion("for (auto &${x} : ${a}) cin >> ${x};", { label: "readv", detail: "read a vector", type: "snippet" }),
      snippetCompletion("ios::sync_with_stdio(false);\ncin.tie(nullptr);", { label: "fastio", type: "snippet" }),
      snippetCompletion("#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\t${}\n\treturn 0;\n}", { label: "main", type: "snippet" })
    ]
  },
  java: {
    support: () => java(),
    keywords: words("abstract boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws true false try void while var"),
    library: words("String StringBuilder Integer Long Double Math System List ArrayList Map HashMap TreeMap Set HashSet TreeSet ArrayDeque PriorityQueue Arrays Collections BufferedReader InputStreamReader StringTokenizer PrintWriter"),
    snippets: [snippetCompletion("for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}", { label: "for", detail: "loop", type: "snippet" }),
      snippetCompletion("System.out.println(${});", { label: "sout", type: "snippet" })]
  },
  py: {
    support: () => python(),
    keywords: words("and as assert break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return try while with yield True False"),
    library: words("print input int str float list dict set tuple range len map sorted sum min max abs enumerate zip reversed any all divmod pow collections heapq bisect itertools defaultdict Counter deque"),
    snippets: [snippetCompletion("for ${i} in range(${n}):\n\t${}", { label: "for", detail: "loop", type: "snippet" }),
      snippetCompletion("list(map(int, input().split()))", { label: "readints", type: "snippet" })]
  },
  rust: { support: () => simple("as break const continue crate else enum false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type use where while", "i32 i64 u32 u64 usize f64 bool char str String Vec Option Result HashMap HashSet BTreeMap"), keywords: [], library: [], snippets: [] },
  go: { support: () => simple("break case chan const continue default defer else for func go goto if import interface map package range return select struct switch type var true false nil", "int int32 int64 uint float64 string bool byte rune error"), keywords: [], library: [], snippets: [] }
};

// Methods offered after "name." when the declaration of name can be read from the code.
const SEQ = "size empty clear begin end rbegin rend";
const MEMBERS = {
  vector: `${SEQ} push_back emplace_back pop_back back front resize assign insert erase reserve`,
  string: `${SEQ} length substr find rfind push_back pop_back back front append insert erase compare c_str`,
  deque: `${SEQ} push_back push_front pop_back pop_front back front`,
  map: `${SEQ} find count contains insert emplace erase lower_bound upper_bound`,
  multimap: `${SEQ} find count insert emplace erase lower_bound upper_bound equal_range`,
  set: `${SEQ} find count contains insert emplace erase lower_bound upper_bound`,
  multiset: `${SEQ} find count insert emplace erase extract lower_bound upper_bound`,
  unordered_map: `${SEQ} find count contains insert emplace erase reserve`,
  unordered_set: `${SEQ} find count contains insert emplace erase reserve`,
  queue: "push emplace pop front back size empty",
  stack: "push emplace pop top size empty",
  priority_queue: "push emplace pop top size empty",
  pair: "first second",
  bitset: "set reset flip test count size any none all to_string"
};
const PY_MEMBERS = { list: "append pop sort reverse index count insert remove extend clear copy", dict: "get keys values items pop setdefault update clear", str: "split strip join replace find count lower upper startswith endswith isdigit" };

export function membersOf(code, name, family) {
  if (family === "py") {
    const m = code.match(new RegExp(`\\b${name}\\s*=\\s*(\\[|\\{|["']|list\\b|dict\\b|str\\b|input\\(\\)(?!\\.split))`));
    if (!m) return null;
    const kind = /^(\[|list)/.test(m[1]) ? "list" : /^(\{|dict)/.test(m[1]) ? "dict" : "str";
    return words(PY_MEMBERS[kind]);
  }
  if (family !== "cpp") return null;
  // The last container type named before the variable in one declaration, outermost first.
  const decl = new RegExp(`\\b(${Object.keys(MEMBERS).join("|")})\\b(?:\\s*<[^;(){}=]*>)?[\\s&*]+(?:\\w+\\s*(?:[\\[(][^;]*?[\\])])?\\s*,\\s*)*${name}\\b`);
  const m = code.match(decl);
  return m ? words(MEMBERS[m[1]]) : null;
}

function completions(family) {
  const lang = LANGS[family] || LANGS.cpp;
  const fixed = [...lang.snippets, ...lang.keywords.map((label) => ({ label, type: "keyword" })), ...lang.library.map((label) => ({ label, type: "function" }))];
  const inCode = ifNotIn(["LineComment", "BlockComment", "Comment", "String"], (context) => {
    const member = context.matchBefore(/[A-Za-z_]\w*\.\w*/);
    if (member) {
      const [name, typed] = member.text.split(".");
      const list = membersOf(context.state.doc.toString(), name, family);
      return list ? { from: context.pos - typed.length, options: list.map((label) => ({ label, type: "method" })), validFor: /^\w*$/ } : null;
    }
    const word = context.matchBefore(/[A-Za-z_]\w*/);
    if (!word && !context.explicit) return null;
    const known = new Set(fixed.map((o) => o.label));
    const mine = (completeAnyWord(context)?.options || []).filter((o) => !known.has(o.label));
    return { from: word ? word.from : context.pos, options: [...fixed, ...mine], validFor: /^\w*$/ };
  });
  return autocompletion({ override: [inCode] });
}

// Colours come from the same variables as the editor themes in styles.css.
const colour = (name) => `var(--tk-${name})`;
const highlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], color: colour("k") },
  { tag: [t.typeName, t.className, t.namespace], color: colour("t") },
  { tag: [t.string, t.character, t.special(t.string)], color: colour("s") },
  { tag: [t.comment, t.lineComment, t.blockComment], color: colour("c"), fontStyle: "italic" },
  { tag: [t.number, t.bool, t.null], color: colour("n") },
  { tag: [t.processingInstruction, t.meta, t.macroName], color: colour("p") },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: colour("f") }
]);

export function create({ parent, value = "", family = "cpp", onRun, onZoom, hint = "" }) {
  const language = new Compartment(), wrap = new Compartment(), size = new Compartment();
  const listeners = [];
  let current = family;
  const langExt = (f) => [(LANGS[f] || LANGS.cpp).support(), completions(f)];
  const zoom = (step) => () => { onZoom?.(step); return true; };
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: value,
      extensions: [
        Prec.highest(keymap.of([
          { key: "Mod-Enter", run: () => { onRun?.(); return true; } },
          { key: "Mod-=", run: zoom(1) }, { key: "Mod-+", run: zoom(1) }, { key: "Mod--", run: zoom(-1) }, { key: "Mod-0", run: zoom(0) }
        ])),
        basicSetup,
        keymap.of([indentWithTab]),
        indentUnit.of("    "),
        EditorState.tabSize.of(4),
        syntaxHighlighting(highlightStyle),
        language.of(langExt(family)),
        wrap.of([]),
        size.of([]),
        placeholder(hint),
        EditorView.contentAttributes.of({ "data-gramm": "false", "data-enable-grammarly": "false", "aria-label": "Code" }),
        EditorView.updateListener.of((update) => { if (update.docChanged) for (const fn of listeners) fn(); })
      ]
    })
  });
  view.dom.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    onZoom?.(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  return {
    view,
    get value() { return view.state.doc.toString(); },
    set value(text) { view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: String(text).replace(/\r\n?/g, "\n") } }); },
    focus() { view.focus(); },
    addEventListener(type, fn) { if (type === "input") listeners.push(fn); },
    setFamily(f) { if (f !== current) { current = f; view.dispatch({ effects: language.reconfigure(langExt(f)) }); } },
    setWrap(on) { view.dispatch({ effects: wrap.reconfigure(on ? EditorView.lineWrapping : []) }); },
    // The text size comes from CSS; a new theme makes CodeMirror measure its lines and numbers again.
    setSize(px) { view.dispatch({ effects: size.reconfigure(EditorView.theme({ ".cm-gutters": { fontSize: `${px}px` } })) }); }
  };
}
