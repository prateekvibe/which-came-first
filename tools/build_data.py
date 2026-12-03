#!/usr/bin/env python3
"""
Builds ../data.js for "Which Came First?" from Wikidata.

    python3 tools/build_data.py

Each category is a SPARQL query returning: item, title (English Wikipedia article),
date, links (number of Wikipedia language editions = popularity) and optionally
img (Commons file) and sub (a small caption). Items are de-duplicated, ranked by
popularity and capped. Hand-curated lists (science milestones, inventions) are
merged in from curated.py.
"""
import hashlib, json, re, sys, urllib.parse
from collections import defaultdict
from pathlib import Path
from wd import sparql
import curated
import curated_v6

OUT = Path(__file__).resolve().parent.parent / "data.js"
EN = "?art schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?title."

def V(*qids):
    return " ".join("wd:" + q for q in qids)

def film(where, min_links, extra=""):
    return f"""SELECT ?item ?title ?date ?links ?sub WHERE {{
      ?item wdt:P31 wd:Q11424; {where}; wdt:P577 ?date; wikibase:sitelinks ?links.
      FILTER(?links >= {min_links}) {extra}
      {EN} }}"""

def people(where, min_links, exclude=()):
    nx = f"FILTER NOT EXISTS {{ ?item wdt:P106 ?x. VALUES ?x {{ {V(*exclude)} }} }}" if exclude else ""
    return f"""SELECT ?item ?title ?date ?links ?img WHERE {{
      ?item wikibase:sitelinks ?links. hint:Prior hint:rangeSafe true. FILTER(?links >= {min_links})
      ?item wdt:P31 wd:Q5. {where} {nx}
      ?item p:P569/psv:P569 [wikibase:timeValue ?date; wikibase:timePrecision 11].
      OPTIONAL {{ ?item wdt:P18 ?img }}
      {EN} }}"""

def things(types, date_prop, min_links, extra="", sub="", exclude_types=()):
    if exclude_types:
        extra += f" FILTER NOT EXISTS {{ ?item wdt:P31 ?xt. VALUES ?xt {{ {V(*exclude_types)} }} }}"
    if min_links >= 25:  # popularity-first scan via the sitelinks range index (much faster)
        head = f"""?item wikibase:sitelinks ?links. hint:Prior hint:rangeSafe true. FILTER(?links >= {min_links})
      VALUES ?type {{ {V(*types)} }} ?item wdt:P31 ?type; wdt:{date_prop} ?date."""
    else:
        head = f"""VALUES ?type {{ {V(*types)} }}
      ?item wdt:P31 ?type; wdt:{date_prop} ?date; wikibase:sitelinks ?links. FILTER(?links >= {min_links})"""
    return f"""SELECT ?item ?title ?date ?links ?img ?sub WHERE {{
      {head} {extra}
      OPTIONAL {{ ?item wdt:P18 ?img }} {sub}
      {EN} }}"""

SUB_LABEL = lambda prop: f"""OPTIONAL {{ ?item wdt:{prop} ?s. ?s rdfs:label ?sub. FILTER(LANG(?sub) = "en") }}"""
BAD_ORGS = ("Q3918", "Q476028", "Q847017", "Q902104", "Q875538", "Q15343039", "Q103229495")
NOT_SPORT = ("Q36180", "Q169470", "Q4964182", "Q82955", "Q170790", "Q593644", "Q1622272", "Q42973", "Q901", "Q6625963", "Q1930187", "Q49757")
INDIAN_LANGS = {"Q5885": "Tamil", "Q8097": "Telugu", "Q36236": "Malayalam", "Q33673": "Kannada"}

NO_EUROVISION = "FILTER NOT EXISTS { ?item wdt:P1344 ?ev. ?ev wdt:P31 wd:Q110288240 }"
LANDMARK_TYPES = ["Q4989906", "Q41176", "Q12518", "Q12280", "Q2977", "Q16560", "Q23413", "Q44539", "Q32815", "Q11303",
                  "Q57821", "Q57831", "Q842402", "Q160742", "Q483110", "Q1370598", "Q24398318", "Q16970", "Q179700",
                  "Q4022", "Q33506", "Q44613"]
# id, name, emoji, tagline, question, verb, kind, scale, queries, cap, date precision ("year" | "day")
CATEGORIES = [
    dict(id="bollywood", name="Bollywood", emoji="🎬", tagline="Mughal-e-Azam se Pathaan tak",
         question="Which movie released first?", verb="Released", kind="film", scale=1, cap=1300, per_decade=60, min_year=1931,
         queries=[film("wdt:P495 wd:Q668; wdt:P364 wd:Q1568", 5)]),
    dict(id="hollywood", name="Hollywood", emoji="🍿", tagline="From King Kong to Dune",
         question="Which movie released first?", verb="Released", kind="film", scale=1, cap=1500, per_decade=60, min_year=1920,
         queries=[film("wdt:P495 wd:Q30; wdt:P364 wd:Q1860", 25)]),
    dict(id="south", name="South Cinema", emoji="🌴", tagline="Tamil · Telugu · Malayalam · Kannada",
         question="Which movie released first?", verb="Released", kind="film", scale=1, cap=1000, per_decade=40, min_year=1931,
         queries=[f"""SELECT ?item ?title ?date ?links ?lang WHERE {{
            VALUES ?lang {{ {V(*INDIAN_LANGS)} }}
            ?item wdt:P31 wd:Q11424; wdt:P495 wd:Q668; wdt:P364 ?lang; wdt:P577 ?date; wikibase:sitelinks ?links.
            FILTER(?links >= 4) {EN} }}"""]),
    dict(id="iicons", name="Indian Icons", emoji="🌟", tagline="Stars, legends, leaders, sports",
         question="Who was born first?", verb="Born", kind="person", scale=1.5, cap=800, precision="day",
         queries=[people("?item wdt:P27 wd:Q668.", 25),
                  people("?item wdt:P27 wd:Q129286. FILTER NOT EXISTS { ?item wdt:P27 ?pk. VALUES ?pk { wd:Q843 wd:Q902 } }", 25)],
         min_year=1800, drop=("George V", "George VI", "Edward VII", "Edward VIII", "Queen Victoria", "Victoria", "Nathuram Godse", "Veerappan", "Dawood Ibrahim", "Ajmal Kasab", "Phoolan Devi", "Charles Sobhraj")),
    dict(id="icons", name="Global Icons", emoji="👑", tagline="Legends, leaders, pop stars",
         question="Who was born first?", verb="Born", kind="person", scale=2, cap=900, precision="day",
         queries=[people("FILTER NOT EXISTS { ?item wdt:P27 ?in. VALUES ?in { wd:Q668 wd:Q129286 } }", 100)], min_year=1400,
         drop=("Adolf Hitler","Joseph Stalin","Benito Mussolini","Pol Pot","Osama bin Laden","Saddam Hussein","Heinrich Himmler","Joseph Goebbels","Hermann Göring","Mao Zedong")),
    dict(id="sports", name="Sports Stars", emoji="⚽", tagline="Footballers, tennis, F1, athletes",
         question="Who was born first?", verb="Born", kind="person", scale=1.2, cap=600, precision="day",
         queries=[people(f"?item wdt:P106 ?occ. VALUES ?occ {{ {V('Q937857','Q10833314','Q3665646','Q11513337','Q10841764','Q11338576','Q13141064','Q10873124','Q15306067','Q13381863','Q11774891','Q2066131')} }}", 50, NOT_SPORT)], min_year=1850),
    dict(id="songs", name="Hit Songs", emoji="🎵", tagline="Which track dropped first?",
         question="Which song came out first?", verb="Released", kind="thing", scale=1, cap=900,
         queries=[things(["Q134556", "Q7366"], "P577", 15, sub=SUB_LABEL("P175"), extra=NO_EUROVISION),
                  things(["Q134556", "Q7366"], "P577", 3, extra="?item wdt:P495 wd:Q668.", sub=SUB_LABEL("P175"))], min_year=1920, no_year_titles=True),
    dict(id="tv", name="TV Shows", emoji="📺", tagline="From Hum Log to Stranger Things",
         question="Which show premiered first?", verb="Premiered", kind="film", scale=1, cap=800,
         queries=[things(["Q5398426"], "P580", 35),
                  things(["Q5398426"], "P580", 4, extra="?item wdt:P495 wd:Q668.")], no_year_titles=True),
    dict(id="games", name="Video Games", emoji="🎮", tagline="Pong to Minecraft and beyond",
         question="Which game came out first?", verb="Released", kind="film", scale=1, cap=600,
         queries=[things(["Q7889"], "P577", 30)], no_year_titles=True),
    dict(id="books", name="Books", emoji="📚", tagline="Classics, bestsellers, epics",
         question="Which book came out first?", verb="Published", kind="film", scale=3, cap=900,
         queries=[things(["Q7725634", "Q8261", "Q571", "Q47461344"], "P577", 40, extra="?item wdt:P50 ?author.", sub=SUB_LABEL("P50")),
                  things(["Q8261"], "P577", 28, extra="?item wdt:P50 ?author.", sub=SUB_LABEL("P50"))], min_year=1450, no_year_titles=True,
         drop_re=r"Convention|Declaration|Charter|Treaty|Covenant|Constitution|Book of Mormon"),
    dict(id="landmarks", name="Landmarks", emoji="🏛️", tagline="Which was built first?",
         question="Which was built first?", verb="Built", kind="thing", scale=6, cap=900,
         queries=[things(LANDMARK_TYPES[i:i + 4], "P571", 40) for i in range(0, len(LANDMARK_TYPES), 4)] +
                 [things(LANDMARK_TYPES[i:i + 6], "P571", 15, extra="?item wdt:P17 wd:Q668.", exclude_types=("Q33506",)) for i in range(0, len(LANDMARK_TYPES), 6)], min_year=-3000, no_year_titles=True),
    dict(id="india", name="Indian History", emoji="🇮🇳", tagline="Plassey to Chandrayaan",
         question="Which happened first?", verb="Happened", kind="thing", scale=4, cap=0, queries=[]),
    dict(id="world", name="World History", emoji="🌍", tagline="Pyramids to the Moon landing",
         question="Which happened first?", verb="Happened", kind="thing", scale=5, cap=120,
         queries=[]),
    dict(id="brands", name="Brands & Companies", emoji="🏷️", tagline="Coca-Cola vs Tata vs Google",
         question="Which was founded first?", verb="Founded", kind="thing", scale=2.5, cap=700,
         queries=[things(["Q4830453", "Q6881511", "Q783794", "Q891723", "Q167037", "Q431289", "Q1058914"], "P571", 45, exclude_types=BAD_ORGS),
                  f"""SELECT ?item ?title ?date ?links ?img WHERE {{
            VALUES ?ex {{ wd:Q638550 wd:Q1376004 }} ?item wdt:P414 ?ex; wdt:P571 ?date; wikibase:sitelinks ?links.
            FILTER(?links >= 8) OPTIONAL {{ ?item wdt:P18 ?img }} {EN} }}"""], min_year=1600, no_year_titles=True),
    dict(id="science", name="Science & Space", emoji="🔭", tagline="Relativity vs the Higgs boson",
         question="Which came first?", verb="Discovered / launched", kind="thing", scale=5, cap=700,
         drop=tuple(curated_v6.SCIENCE_DROP), queries=[things(["Q11344"], "P575", 1),
                  things(["Q26529", "Q40218", "Q752783", "Q5916"], "P619", 45)], min_year=1500, no_year_titles=True),
    dict(id="tech", name="Inventions & Tech", emoji="💡", tagline="Printing press to ChatGPT",
         question="Which came first?", verb="Came out", kind="thing", scale=3, cap=700,
         drop=tuple(curated_v6.TECH_DROP), queries=[things(["Q8076", "Q19723451", "Q620615", "Q6368", "Q3220391", "Q9135", "Q1371849"], "P577", 35),
                  things(["Q620615", "Q6368", "Q3220391", "Q9135"], "P571", 35)], min_year=1400, no_year_titles=True),
    dict(id="bsongs", name="Bollywood Songs", emoji="🎶", tagline="Lag Ja Gale to Kesariya",
         question="Which song came out first?", verb="Released", kind="film", scale=1.5, cap=0, queries=[]),
]

def clean_title(t):
    return re.sub(r"\s*\([^)]*\)$", "", t).strip()

def parse_date(s):
    """'1975-08-15T00:00:00Z' or '-0500-01-01T…' → (year, 'YYYY-MM-DD' or None)."""
    m = re.match(r"^(-?)(\d+)-(\d\d)-(\d\d)", s)
    if not m:
        return None, None
    y = int(m.group(2)) * (-1 if m.group(1) else 1)
    return y, (f"{y:04d}-{m.group(3)}-{m.group(4)}" if y > 0 else None)

def commons_path(url):
    """Commons Special:FilePath URL → 'a/ab/File_name.jpg' (client builds the thumb URL)."""
    name = urllib.parse.unquote(url.rsplit("/", 1)[-1]).replace(" ", "_")
    if not re.search(r"\.(jpe?g|png|svg|gif|webp|tiff?)$", name, re.I):
        return None
    h = hashlib.md5(name.encode()).hexdigest()
    return f"{h[0]}/{h[:2]}/{name}"

def build(cat):
    items = {}
    for q in cat["queries"]:
        rows = sparql(q)
        print(f"  {cat['id']}: {len(rows)} rows")
        for r in rows:
            y, d = parse_date(r["date"])
            if y is None or y > 2026:
                continue
            it = items.setdefault(r["item"], dict(wiki=r["title"], links=int(r["links"]), dates=[], img=None, sub=None))
            it["dates"].append((y, d))
            if r.get("img") and not it["img"]:
                it["img"] = commons_path(r["img"])
            if r.get("sub") and not it["sub"]:
                it["sub"] = r["sub"]
            if r.get("lang"):
                it["sub"] = INDIAN_LANGS[r["lang"].rsplit("/", 1)[-1]]
    today = __import__("datetime").date.today().isoformat()
    drop = set(cat.get("drop", ()))
    curated_titles = {r[0].lower() for r in curated.EXTRA.get(cat["id"], [])} | \
                     {clean_title(r[2]).lower() for r in curated.EXTRA.get(cat["id"], []) if r[2]}
    out = []
    for qid, it in items.items():
        y, d = min(it["dates"], key=lambda x: x[0])
        full = min(x[1] or "" for x in it["dates"] if x[0] == y)
        t = clean_title(it["wiki"])
        if y < cat.get("min_year", -10000) or (full and full > today) or t in drop or t.lower() in curated_titles:
            continue
        if cat.get("drop_re") and re.search(cat["drop_re"], t):
            continue
        if cat.get("no_year_titles") and re.search(r"\b(1[0-9]{3}|20[0-9]{2})\b", it["wiki"]):
            continue
        if cat.get("precision") != "day":
            d = None
        out.append(dict(qid=qid, **it, year=y, date=d))
    if cat["kind"] == "person":
        out = [o for o in out if o["date"]]
    out.sort(key=lambda o: -o["links"])
    # keep the most popular items, but make sure every decade has some representation
    cap, keep = cat["cap"], []
    if cat.get("per_decade"):
        by_dec = defaultdict(list)
        for o in out:
            by_dec[o["year"] // 10].append(o)
        seen = set()
        for lst in by_dec.values():
            for o in lst[: cat["per_decade"]]:
                keep.append(o); seen.add(o["qid"])
        for o in out:
            if len(keep) >= cap:
                break
            if o["qid"] not in seen:
                keep.append(o)
    else:
        keep = out[:cap]
    # drop exact duplicate titles within a category (keeps the more popular one)
    titles, final = set(), []
    for o in sorted(keep, key=lambda o: -o["links"]):
        t = clean_title(o["wiki"])
        key = (t.lower(), o["year"]) if cat["kind"] == "film" else t.lower()
        if key in titles:
            continue
        titles.add(key)
        final.append(o)
    return final

def with_images(rows):
    """Attach a Commons photo (via the article's Wikidata item) to hand-picked rows."""
    rows = [list(r) + [0] * (6 - len(r)) for r in rows]
    titles = sorted({r[2] or r[0] for r in rows})
    found = {}
    for i in range(0, len(titles), 80):
        vals = " ".join(json.dumps(t) + "@en" for t in titles[i:i + 80])
        res = sparql(f"""SELECT ?title ?img WHERE {{ VALUES ?title {{ {vals} }}
            ?art schema:name ?title; schema:isPartOf <https://en.wikipedia.org/>; schema:about ?item.
            ?item wdt:P18 ?img }}""")
        for r in res:
            found.setdefault(r["title"], commons_path(r["img"]))
    out = []
    for r in rows:
        r[5] = r[5] or found.get(r[2] or r[0]) or 0
        while r and r[-1] == 0:
            r.pop()
        out.append(r)
    print(f"  curated photos: {sum(1 for r in out if len(r) > 5)}/{len(out)}")
    return out

def row(o):
    title = clean_title(o["wiki"])
    when = o["date"] or o["year"]
    r = [title, when, o["wiki"] if o["wiki"] != title else 0, o["sub"] or 0, o["links"], o["img"] or 0]
    while r and r[-1] == 0:
        r.pop()
    return r

def bollywood_song_rows():
    """Songs from tools/bollywood_songs.txt. Year = the film's release year on Wikidata; fame = the film's sitelinks."""
    import curated_more
    films, solo = [], []
    for line in (Path(__file__).parent / "bollywood_songs.txt").read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("@"):
            y, rest = line[1:].split(" ", 1)
            t, singer = [x.strip() for x in rest.split("::")]
            solo.append((t, int(y), singer))
        else:
            f, songs = [x.strip() for x in line.split("::")]
            films.append((f, [x.strip() for x in songs.split(";") if x.strip()]))
    titles = sorted({f for f, _ in films})
    info = {}
    for i in range(0, len(titles), 60):
        vals = " ".join(json.dumps(t) + "@en" for t in titles[i:i + 60])
        for r in sparql(f"""SELECT ?title ?date ?links WHERE {{ VALUES ?title {{ {vals} }}
            ?art schema:name ?title; schema:isPartOf <https://en.wikipedia.org/>; schema:about ?item.
            ?item wdt:P577 ?date; wikibase:sitelinks ?links }}"""):
            y = int(r["date"][:5].lstrip("+")) if r["date"][0] in "+-" else int(r["date"][:4])
            old = info.get(r["title"])
            info[r["title"]] = (min(y, old[0]) if old else y, int(r["links"]))
    for f in [f for f in titles if f not in info]:
        m = re.search(r"\((\d{4})", f)
        yr = f"FILTER(YEAR(?date) >= {int(m.group(1)) - 1} && YEAR(?date) <= {int(m.group(1)) + 1})" if m else ""
        res = sparql(f"""SELECT ?date ?links WHERE {{ ?item rdfs:label {json.dumps(clean_title(f))}@en;
            wdt:P31/wdt:P279* wd:Q11424; wdt:P495 wd:Q668; wdt:P577 ?date; wikibase:sitelinks ?links. {yr} }}""")
        if res:
            best = max(res, key=lambda r: int(r["links"]))
            y = min(int(r["date"][:4]) for r in res if r["links"] == best["links"])
            info[f] = (y, int(best["links"]))
    # Not on Wikidata by name, or matched to a same-named film from another year.
    info.update({"Bad Newz": (2024, 10), "Chandu Champion": (2024, 10), "Dil Hai Ki Manta Nahin": (1991, 12),
                 "Kabhi Khushi Kabhie Gham...": (2001, 40), "Amar Prem": (1972, 14), "Chaalbaaz": (1989, 10)})
    missing = [f for f in titles if f not in info]
    if missing:
        print("  films not found on Wikidata:", missing)
    rows, seen = [], set()
    for f, songs in films:
        if f not in info:
            continue
        y, links = info[f]
        name = clean_title(f)
        for k, s in enumerate(songs):
            t = s if s.lower() not in seen else f"{s} ({name})"
            seen.add(t.lower())
            rows.append([t, y, f, name, round(links * (1 - 0.1 * min(k, 5)), 1)])
    for t, y, singer in solo:
        if t.lower() not in seen:
            seen.add(t.lower()); rows.append([t, y, 0, singer, 12])
    for t, y, w, sub in curated_more.BOLLYWOOD_SONGS:
        if t.lower() not in seen:
            seen.add(t.lower()); rows.append([t, y, w, sub, 12])
    print(f"  bollywood songs: {len(rows)} from {len(info)} films")
    (Path(__file__).parent / ".cache" / "bsongs_films.json").write_text(json.dumps(info, indent=0))
    return rows

def main():
    only = set(sys.argv[1:])
    topics = []
    for cat in CATEGORIES:
        if only and cat["id"] not in only:
            continue
        print("building", cat["id"])
        items = build(cat)
        rows = [row(o) for o in items]
        rows += with_images(curated.EXTRA.get(cat["id"], []))
        if cat["id"] == "bsongs":
            rows += bollywood_song_rows()
        meta = {k: cat[k] for k in ("id", "name", "emoji", "tagline", "question", "verb", "kind", "scale")}
        meta["items"] = rows
        topics.append(meta)
        yrs = sorted(r[1] if isinstance(r[1], int) else int(r[1][:4]) for r in rows)
        print(f"  → {len(rows)} items, {yrs[0]}–{yrs[-1]}")
    body = ",\n".join(
        "{" + ",".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False)}" for k, v in t.items() if k != "items")
        + ',"items":[\n' + ",\n".join(json.dumps(r, ensure_ascii=False) for r in t["items"]) + "]}"
        for t in topics)
    OUT.write_text(
        "/* Generated by tools/build_data.py from Wikidata (CC0) + tools/curated.py. Do not edit by hand.\n"
        " * Row: [title, year | 'YYYY-MM-DD', wikipediaTitle|0, subtitle|0, popularity, commonsImagePath] */\n"
        f"window.WCF_DATA_VERSION = {json.dumps(__import__('datetime').date.today().isoformat())};\n"
        "window.WCF_TOPICS = [\n" + body + "\n];\n", encoding="utf-8")
    total = sum(len(t["items"]) for t in topics)
    print(f"wrote {OUT} — {len(topics)} topics, {total} items, {OUT.stat().st_size // 1024} KB")

if __name__ == "__main__":
    main()
