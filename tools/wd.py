"""Tiny Wikidata SPARQL helper used by build_data.py."""
import hashlib, json, time, urllib.parse, urllib.request
from pathlib import Path

CACHE = Path(__file__).resolve().parent / ".cache"

UA = "WhichCameFirstGame/2.0 (offline data build; non-commercial)"

def sparql(query, retries=4):
    CACHE.mkdir(exist_ok=True)
    f = CACHE / (hashlib.sha1(query.encode()).hexdigest() + ".json")
    if f.exists():
        return json.loads(f.read_text())
    data = urllib.parse.urlencode({"query": query}).encode()
    for attempt in range(retries):
        try:
            req = urllib.request.Request("https://query.wikidata.org/sparql", data=data,
                headers={"Accept": "application/sparql-results+json", "User-Agent": UA,
                         "Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=90) as r:
                rows = [{k: v["value"] for k, v in b.items()} for b in json.load(r)["results"]["bindings"]]
            f.write_text(json.dumps(rows))
            return rows
        except Exception as e:
            print("  retry", attempt, e)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("query failed")
