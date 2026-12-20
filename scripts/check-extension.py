"""Checks the extension before a merge: python scripts/check-extension.py [zip folder]

- manifest.json is Manifest V3 and every file it names exists
- every script and stylesheet the HTML pages load exists
- every JavaScript file parses (node --check, when Node is installed)
- with a zip folder (from scripts/build-zips.py): both zips hold manifest.json at the root, every file the
  manifest names and every folder the extension needs, offscreen/ included; the Chrome zip has no
  background.scripts and the Firefox zip keeps it

Exits with 1 and lists every problem if anything is wrong.
"""
import json, re, shutil, subprocess, sys, zipfile
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDERS = ["icons", "offscreen", "popup", "settings", "src"]  # what the extension needs at run time
problems = []


def manifest_files(manifest):
    """Every file path the manifest points to, without the http(s) match patterns."""
    files = set()
    for size in (manifest.get("icons") or {}).values():
        files.add(size)
    action = manifest.get("action") or {}
    files.update((action.get("default_icon") or {}).values())
    if action.get("default_popup"):
        files.add(action["default_popup"])
    background = manifest.get("background") or {}
    if background.get("service_worker"):
        files.add(background["service_worker"])
    files.update(background.get("scripts") or [])
    for group in manifest.get("content_scripts") or []:
        files.update(group.get("js") or [])
        files.update(group.get("css") or [])
    for group in manifest.get("web_accessible_resources") or []:
        files.update(r for r in group.get("resources") or [] if "*" not in r)
    for key in ("options_page", "devtools_page"):
        if manifest.get(key):
            files.add(manifest[key])
    if (manifest.get("options_ui") or {}).get("page"):
        files.add(manifest["options_ui"]["page"])
    return sorted(files)


class Assets(HTMLParser):
    """The local scripts and stylesheets an HTML page loads."""
    def __init__(self):
        super().__init__()
        self.found = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        ref = a.get("src") if tag == "script" else a.get("href") if tag == "link" and a.get("rel") == "stylesheet" else None
        if ref and not re.match(r"^[a-z]+:|^//", ref):
            self.found.append(ref.split("?")[0].split("#")[0])


def check_source():
    try:
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        problems.append(f"manifest.json can't be read: {error}")
        return None
    if manifest.get("manifest_version") != 3:
        problems.append(f"manifest.json: manifest_version is {manifest.get('manifest_version')}, not 3")
    for name in manifest_files(manifest):
        if not (ROOT / name).is_file():
            problems.append(f"manifest.json names {name}, which doesn't exist")
    background = manifest.get("background") or {}
    if not background.get("service_worker") or not background.get("scripts"):
        problems.append("manifest.json: background needs both service_worker (Chrome) and scripts (Firefox)")
    if not ((manifest.get("browser_specific_settings") or {}).get("gecko") or {}).get("id"):
        problems.append("manifest.json: browser_specific_settings.gecko.id is missing (Firefox needs it)")

    for page in sorted(ROOT.glob("*/*.html")):
        if page.parent.name not in FOLDERS:
            continue
        parser = Assets()
        parser.feed(page.read_text(encoding="utf-8"))
        for ref in parser.found:
            if not (page.parent / ref).resolve().is_file():
                problems.append(f"{page.relative_to(ROOT)} loads {ref}, which doesn't exist")

    node = shutil.which("node")
    if not node:
        print("Node isn't installed: skipped the JavaScript syntax check")
    else:
        scripts = [ROOT / "background.js", *sorted(p for f in FOLDERS for p in (ROOT / f).rglob("*.js"))]
        for script in scripts:
            run = subprocess.run([node, "--check", str(script)], capture_output=True, text=True)
            if run.returncode:
                problems.append(f"{script.relative_to(ROOT)} doesn't parse:\n{run.stderr.strip()}")
    return manifest


def check_zip(path, manifest, firefox):
    if not path.is_file():
        problems.append(f"{path.name} wasn't built")
        return
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        if "manifest.json" not in names:
            problems.append(f"{path.name}: manifest.json isn't at the root of the zip")
            return
        built = json.loads(z.read("manifest.json").decode("utf-8"))
    for name in manifest_files(built):
        if name not in names:
            problems.append(f"{path.name}: {name} is missing")
    for folder in FOLDERS:
        if not any(n.startswith(folder + "/") for n in names):
            problems.append(f"{path.name}: the {folder}/ folder is missing")
    scripts = (built.get("background") or {}).get("scripts")
    if firefox and not scripts:
        problems.append(f"{path.name}: background.scripts is missing, which Firefox needs")
    if not firefox and scripts:
        problems.append(f"{path.name}: background.scripts is still there, which Chrome warns about")


manifest = check_source()
if len(sys.argv) > 1 and manifest is not None:
    out = Path(sys.argv[1])
    check_zip(out / "cf-infinity-v0.zip", manifest, firefox=False)
    check_zip(out / "cf-infinity-v0-firefox.zip", manifest, firefox=True)

if problems:
    print(f"{len(problems)} problem(s):")
    for p in problems:
        print(f"- {p}")
    sys.exit(1)
print("All checks passed")
