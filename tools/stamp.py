"""Run before each commit: bumps version.json and cache-busting ?v= on script tags,
so open dashboards reload themselves onto the new code."""
import re, json, datetime, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
v = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M%S")
(root / "version.json").write_text(json.dumps({"version": v}) + "\n")
for f in ("index.html", "admin.html"):
    p = root / f
    p.write_text(re.sub(r'(assets/(?:config|common)\.js)\?v=[^"]*', rf'\1?v={v}', p.read_text()))
print("version", v)
