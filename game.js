(() => {
  "use strict";

  const TIME_LIMIT = 15; // seconds for the speed bonus
  const $ = (id) => document.getElementById(id);
  const PARAMS = new URLSearchParams(location.search);

  // Target gap between the two items (years × topic scale). 7 anchor points, stretched to any round count.
  const MODES = {
    climb:  { name: "Time Warp", short: "W", desc: "Easy → brutal", poolFrom: 0.15, poolTo: 0.55,
              gaps: [[35, 99], [22, 50], [14, 30], [8, 18], [4, 10], [2, 6], [0, 3]] },
    easy:   { name: "Easy", short: "E", desc: "Decades apart", poolFrom: 0.25, poolTo: 0.35,
              gaps: [[30, 99], [25, 80], [20, 70], [18, 60], [15, 50], [12, 40], [10, 35]] },
    medium: { name: "Medium", short: "M", desc: "Years apart", poolFrom: 0.4, poolTo: 0.5,
              gaps: [[15, 40], [12, 30], [10, 25], [8, 20], [6, 15], [5, 12], [4, 10]] },
    hard:   { name: "Hard", short: "H", desc: "Neck and neck", poolFrom: 0.6, poolTo: 0.75,
              gaps: [[3, 8], [2, 6], [2, 5], [1, 4], [1, 3], [0, 2], [0, 1.5]] },
  };
  const BASE = { climb: (t) => 100 + Math.round(t * 150), easy: () => 100, medium: () => 150, hard: () => 200 };
  const TIERS = ["Warm-up", "Easy peasy", "Hmm…", "Getting tricky", "Spicy 🌶️", "Very spicy 🌶️🌶️", "Final boss 💀"];
  const RANKS = [
    [1, "Time Lord 🕰️"], [0.85, "Chrono Champ 🏅"], [0.7, "Nostalgia Ninja 🥷"],
    [0.45, "History Buff 📚"], [0.15, "Time Tourist 🧳"], [0, "Lost in Time 🌀"],
  ];
  const QUIPS = {
    ok: ["Nailed it!", "Time-travel certified.", "Sharp!", "You were there, weren't you?", "Too easy?", "Encyclopedia mode."],
    no: ["Plot twist!", "History says no.", "Time is a flat circle.", "Oof.", "The timeline disagrees.", "Wrong era, friend."],
    close: ["So close it hurts.", "Honestly? Brutal one.", "That was a coin flip."],
  };
  const FILMY = {
    ok: ["Mogambo khush hua! 😈", "Ekdum jhakaas!", "All is well! 🎉", "Bahut hard, bahut hard!", "Picture abhi baaki hai…"],
    no: ["Kitne aadmi the? 🔫", "Tareekh pe tareekh!", "Yeh haath mujhe de de, Thakur!", "Don't angry me! 😤", "Rishte mein toh hum… galat hain."],
  };
  const FILMY_TOPICS = new Set(["bollywood", "south", "iicons"]);

  // ---------- data prep ----------
  const YEAR_MS = 365.2425 * 864e5;
  const DATA_VERSION = window.WCF_DATA_VERSION || "1";
  const topics = window.WCF_TOPICS.map((t) => {
    const items = t.items.map(([title, when, wiki, sub, pop, img], i) => {
      const isDate = typeof when === "string";
      const year = isDate ? +when.slice(0, 4) : when;
      const v = isDate ? 1970 + Date.parse(when + "T12:00:00Z") / YEAR_MS : year + 0.5;
      return { id: t.id + ":" + i, topic: t.id, title, year, date: isDate ? when : null,
        wiki: wiki || null, sub: sub || null, pop: pop || 50, img: img || null, v };
    });
    // popularity rank 0 (most famous) … 1 (least); stable tie-break keeps seeded games identical everywhere
    const order = [...items].sort((a, b) => b.pop - a.pop || (a.title < b.title ? -1 : 1));
    order.forEach((it, r) => { it.rank = r / Math.max(1, order.length - 1); });
    return { ...t, items, byRank: order };
  });
  const MIX = { id: "mix", name: "Everything Mix", emoji: "🎲", tagline: "A bit of every topic", question: "Which came first?", verb: "", kind: "thing", scale: 1 };
  const topicById = (id) => topics.find((t) => t.id === id);
  const allTopicIds = ["mix", ...topics.map((t) => t.id)];

  // ---------- persistence (all best-effort) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("wcf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("wcf:" + k, JSON.stringify(v)); } catch {} },
  };

  // ---------- RNG ----------
  function mulberry32(a) {
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

  // ---------- game codes ----------
  // A code fully describes a game: topic, mode, rounds and seed → identical questions on every device.
  const CODE_ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const randCode = (n) => Array.from({ length: n }, () => CODE_ALPHA[Math.floor(Math.random() * CODE_ALPHA.length)]).join("");
  function specToCode(s) {
    const ti = allTopicIds.indexOf(s.topic);
    return `${CODE_ALPHA[ti]}${MODES[s.mode].short}${s.rounds}-${s.seed}`;
  }
  function codeToSpec(code) {
    const m = /^([A-Z2-9])([WEMH])(\d{1,2})-([A-Z2-9]{4,8})$/.exec(code.trim().toUpperCase().replace(/\s+/g, ""));
    if (!m) return null;
    const topic = allTopicIds[CODE_ALPHA.indexOf(m[1])];
    const mode = Object.keys(MODES).find((k) => MODES[k].short === m[2]);
    const rounds = +m[3];
    if (!topic || !mode || rounds < 3 || rounds > 20) return null;
    return { topic, mode, rounds, seed: m[4] };
  }

  // ---------- images ----------
  const API = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&redirects=1" +
    "&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=500&pilicense=any&ppprop=disambiguation";
  // Wikimedia only serves standard thumbnail widths (e.g. 250, 330, 500, 960); others return an error page.
  function commonsUrl(path) {
    const parts = path.split("/"), file = parts.pop();
    let thumb = "500px-" + file;
    if (/\.svg$/i.test(file)) thumb += ".png";
    else if (/\.tiff?$/i.test(file)) thumb = "lossless-page1-400px-" + file + ".png";
    return `https://upload.wikimedia.org/wikipedia/commons/thumb/${parts.join("/")}/${encodeURIComponent(file)}/${encodeURIComponent(thumb)}`;
  }
  function commonsOriginal(path) {
    const parts = path.split("/"), file = parts.pop();
    return `https://upload.wikimedia.org/wikipedia/commons/${parts.join("/")}/${encodeURIComponent(file)}`;
  }
  async function articleImage(item) {
    try {
      const q = await wikiQuery("&titles=" + encodeURIComponent(item.wiki || item.title));
      const pg = (q.pages || [])[0];
      return (pg && pg.thumbnail && pg.thumbnail.source) || null;
    } catch { return null; }
  }
  const imgWait = new Map();
  function slot(item) {
    if (!imgWait.has(item.id)) { let res; const p = new Promise((r) => (res = r)); imgWait.set(item.id, { p, res, done: false }); }
    return imgWait.get(item.id);
  }
  const imageFor = (item) => slot(item).p;
  const cacheKey = (item) => `img3:${item.topic}:${item.title}:${item.year}`;
  function settle(item, src, cache) {
    const s = slot(item);
    if (s.done) return;
    s.done = true; s.res(src);
    if (cache) store.set(cacheKey(item), src);
  }
  async function wikiQuery(params) {
    const r = await fetch(API + params);
    return (await r.json()).query || {};
  }
  async function prefetchImages(items) {
    const need = [];
    for (const it of items) {
      if (slot(it).done) continue;
      if (it.img) { settle(it, commonsUrl(it.img)); continue; }
      const c = store.get(cacheKey(it), undefined);
      if (c !== undefined) { settle(it, c); continue; }
      need.push(it);
    }
    for (let i = 0; i < need.length; i += 45) {
      const batch = need.slice(i, i + 45);
      try {
        const titles = batch.map((it) => it.wiki || it.title);
        const q = await wikiQuery("&titles=" + encodeURIComponent([...new Set(titles)].join("|")));
        const follow = (t) => {
          for (const n of q.normalized || []) if (n.from === t) t = n.to;
          for (const n of q.redirects || []) if (n.from === t) t = n.to;
          return t;
        };
        const pages = new Map((q.pages || []).map((pg) => [pg.title, pg]));
        const misses = [];
        batch.forEach((it, k) => {
          const pg = pages.get(follow(titles[k]));
          if (pg && !pg.missing && !(pg.pageprops && "disambiguation" in pg.pageprops)) settle(it, (pg.thumbnail && pg.thumbnail.source) || null, true);
          else misses.push(it);
        });
        await Promise.all(misses.map(async (it) => {           // rare: curated rows without an exact article
          try {
            const term = it.topic === "bollywood" || it.topic === "hollywood" ? `${it.title} ${it.year} film` : it.title;
            const sq = await wikiQuery("&generator=search&gsrlimit=1&gsrsearch=" + encodeURIComponent(term));
            const pg = (sq.pages || [])[0];
            settle(it, (pg && pg.thumbnail && pg.thumbnail.source) || null, true);
          } catch { settle(it, null); }
        }));
      } catch {
        batch.forEach((it) => settle(it, null)); // offline: title cards, don't cache
      }
    }
  }

  // ---------- state ----------
  const state = {
    topicId: allTopicIds.includes(store.get("topic", "")) ? store.get("topic", "") : "bollywood",
    mode: MODES[store.get("mode", "")] ? store.get("mode", "") : "climb",
    name: store.get("name", ""),
  };
  let game = null;
  let timerRAF = 0;

  // ---------- sound ----------
  let actx = null;
  function beep(freqs, dur = 0.12, type = "sine", gap = 0.08, vol = 0.12) {
    if (store.get("mute", false)) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      freqs.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        const t0 = actx.currentTime + i * gap;
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
      });
    } catch {}
  }
  const sfx = {
    pick: () => beep([520], 0.06, "triangle"),
    ok: () => beep([523, 659, 784], 0.16, "triangle"),
    streak: () => beep([523, 659, 784, 1047], 0.14, "square", 0.07, 0.06),
    no: () => beep([220, 160], 0.22, "sawtooth", 0.12, 0.07),
    tick: () => beep([880], 0.03, "square", 0, 0.03),
    fanfare: () => beep([392, 523, 659, 784, 1047], 0.2, "triangle", 0.11),
    join: () => beep([660, 880], 0.1, "triangle", 0.09),
  };

  // ---------- confetti ----------
  const cv = $("confetti"), cx = cv.getContext("2d");
  let parts = [], confRAF = 0;
  function confetti(n = 90, x = innerWidth / 2, y = innerHeight / 2) {
    cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
    cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    const cols = ["#ffc53d", "#ff3d8b", "#3de0ff", "#2fe08a", "#ffffff", "#a66bff"];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 9;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 6, r: 4 + Math.random() * 5,
        c: cols[i % cols.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, life: 90 + Math.random() * 40 });
    }
    if (!confRAF) confRAF = requestAnimationFrame(stepConfetti);
  }
  function stepConfetti() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life-- > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vy += 0.28; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = Math.min(1, p.life / 30);
      cx.fillStyle = p.c; cx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); cx.restore();
    }
    confRAF = parts.length ? requestAnimationFrame(stepConfetti) : 0;
  }

  // ---------- helpers ----------
  const fmtYear = (y) => (y < 0 ? `${-y} BC` : String(y));
  const fmtDate = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const topicMeta = (id) => (id === "mix" ? MIX : topicById(id));
  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    scrollTo({ top: 0 });
  }
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2600);
  }
  async function shareText(text) {
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); toast("Copied to clipboard!"); }
    catch { toast("Couldn't copy. Screenshot it! 📸"); }
  }
  function gapText(a, b) {
    const d = Math.abs(a.v - b.v);
    if (a.date && b.date && d < 1) {
      const days = Math.round(d * 365.2425);
      return days <= 1 ? "Born a day apart!" : `Just ${days} days apart!`;
    }
    const y = !a.date && !b.date ? Math.abs(a.year - b.year) : Math.round(d);
    return y === 0 ? "Less than a year apart" : `${y} year${y === 1 ? "" : "s"} apart`;
  }

  // ---------- question generation ----------
  function gapRange(mode, q, n) {
    const g = MODES[mode].gaps, x = n <= 1 ? 0 : (q / (n - 1)) * (g.length - 1);
    const i = Math.min(g.length - 2, Math.floor(x)), f = x - i;
    return [g[i][0] + (g[i + 1][0] - g[i][0]) * f, g[i][1] + (g[i + 1][1] - g[i][1]) * f];
  }
  function makePair(t, mode, q, n, used, rnd, avoid) {
    const M = MODES[mode];
    let [lo, hi] = gapRange(mode, q, n).map((x) => x * t.scale);
    let frac = M.poolFrom + (M.poolTo - M.poolFrom) * (n <= 1 ? 1 : q / (n - 1));
    const valid = (a, b) => {
      if (a === b || a.title === b.title) return false;
      if (!a.date || !b.date) { if (a.year === b.year) return false; }
      else if (a.date === b.date) return false;
      const g = Math.abs(a.v - b.v);
      return g >= lo && g <= hi;
    };
    for (let widen = 0; widen < 14; widen++) {
      const size = Math.max(40, Math.round(t.byRank.length * Math.min(1, frac)));
      let pool = t.byRank.slice(0, size).filter((it) => !used.has(it.id));
      if (avoid && widen < 6) { const fresh = pool.filter((it) => !avoid.has(it.id)); if (fresh.length > 30) pool = fresh; }
      for (let tries = 0; tries < 40; tries++) {
        const a = pick(pool, rnd);
        const opts = pool.filter((b) => valid(a, b));
        if (opts.length) {
          const b = pick(opts, rnd);
          return rnd() < 0.5 ? [a, b] : [b, a];
        }
      }
      lo *= 0.75; hi = hi * 1.3 + 1; frac += 0.15;
    }
    const pool = t.items.filter((it) => !used.has(it.id));
    const a = pick(pool, rnd);
    return [a, pick(pool.filter((x) => x.year !== a.year), rnd)];
  }
  function buildRounds(spec, seeded) {
    const rnd = mulberry32(hash(spec.topic + "|" + spec.mode + "|" + spec.rounds + "|" + spec.seed + "|" + DATA_VERSION));
    const used = new Set();
    const avoid = seeded ? null : new Set(store.get("seen", []));
    const rounds = [];
    let last = null;
    for (let q = 0; q < spec.rounds; q++) {
      let t;
      if (spec.topic === "mix") {
        do { t = pick(topics, rnd); } while (t.id === last && topics.length > 1);
      } else t = topicById(spec.topic);
      last = t.id;
      const pair = makePair(t, spec.mode, q, spec.rounds, used, rnd, avoid);
      pair.forEach((it) => used.add(it.id));
      rounds.push({ t, pair });
    }
    return rounds;
  }
  function rememberSeen(rounds) {
    const seen = store.get("seen", []);
    const ids = rounds.flatMap((r) => r.pair.map((it) => it.id));
    store.set("seen", [...ids, ...seen.filter((id) => !ids.includes(id))].slice(0, 600));
  }

  // ---------- home ----------
  function renderHome() {
    $("topics").innerHTML = [MIX, ...topics].map((t) => `
      <button class="topic ${t.id === state.topicId ? "sel" : ""} ${t.id === "mix" ? "mix" : ""}" data-topic="${t.id}">
        <div class="em">${t.emoji}</div><div class="nm">${esc(t.name)}</div>
        <div class="tg">${esc(t.tagline)}${t.items ? ` · ${t.items.length.toLocaleString()}` : ""}</div>
      </button>`).join("");
    $("modes").innerHTML = Object.entries(MODES).map(([k, m]) => `
      <button class="mode ${k === state.mode ? "sel" : ""}" data-mode="${k}"><b>${m.name}</b><small>${m.desc}</small></button>`).join("");
    const best = store.get(`best:${state.topicId}:${state.mode}`, null);
    const daily = store.get(`daily:${todayKey()}`, null);
    $("best").textContent = best ? `🏆 Best in ${topicMeta(state.topicId).name} · ${MODES[state.mode].name}: ${best.score} pts` : "";
    $("daily").innerHTML = daily ? `📅 Daily done: ${daily.right}/10 ✓` : "📅 Daily Challenge <small>10 Qs · all topics</small>";
    const total = topics.reduce((s, t) => s + t.items.length, 0);
    $("count").textContent = total.toLocaleString();
  }
  $("topics").addEventListener("click", (e) => {
    const b = e.target.closest("[data-topic]"); if (!b) return;
    state.topicId = b.dataset.topic; store.set("topic", state.topicId); sfx.pick(); renderHome();
  });
  $("modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]"); if (!b) return;
    state.mode = b.dataset.mode; store.set("mode", state.mode); sfx.pick(); renderHome();
  });

  // ---------- game ----------
  // kind: "solo" | "daily" | "challenge" | "live"
  function startGame(spec, kind) {
    const seeded = kind !== "solo";
    const rounds = buildRounds(spec, seeded);
    if (kind === "solo") rememberSeen(rounds);
    game = { spec, kind, rounds, n: spec.rounds, q: 0, score: 0, streak: 0, bestStreak: 0,
      peeks: kind === "live" ? 0 : 1, results: [], locked: false,
      opp: kind === "live" ? { name: net.oppName, score: 0, answers: [], ready: -1 } : null, ready: -1 };
    prefetchImages(rounds.flatMap((r) => r.pair)).then(() =>
      rounds.forEach((r) => r.pair.forEach((it) => imageFor(it).then((src) => { if (src) new Image().src = src; }))));
    show("game");
    renderRound();
  }

  function fallbackHTML(t, item) {
    const h = hash(item.title);
    const c1 = `hsl(${h % 360} 70% 38%)`, c2 = `hsl(${(h >> 8) % 360} 75% 22%)`;
    return `<div class="fallback" style="background:linear-gradient(150deg,${c1},${c2})">
      <div><span class="big-em">${t.emoji}</span>${esc(item.title)}</div></div>`;
  }

  function fillCard(el, t, item) {
    el.className = "card " + t.kind;
    el.disabled = false;
    el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    el.dataset.item = item.id;
    el.innerHTML = `
      <div class="poster shimmer">${fallbackHTML(t, item)}<img alt="" draggable="false" /><div class="reveal"></div></div>
      <div class="meta"><div class="t">${esc(item.title)}</div>${item.sub ? `<div class="s">${esc(item.sub)}</div>` : ""}</div>`;
    const img = el.querySelector("img"), poster = el.querySelector(".poster");
    img.alt = item.title;
    const done = () => poster.classList.remove("shimmer");
    img.onload = () => { img.classList.add("on"); done(); };
    // fallbacks: thumbnail → original file (small images have no 500px thumb) → the article's lead image
    const chain = item.img ? [() => commonsOriginal(item.img), () => articleImage(item)] : [];
    img.onerror = async () => {
      const next = chain.shift();
      const src = next ? await next() : null;
      if (el.dataset.item !== item.id) return;
      if (src && src !== img.src) img.src = src; else if (chain.length) img.onerror(); else { img.remove(); done(); }
    };
    imageFor(item).then((src) => {
      if (el.dataset.item !== item.id) return;
      if (src) img.src = src; else { img.remove(); done(); }
    });
  }

  function renderScore() {
    const g = game;
    if (g.opp) {
      $("score").innerHTML = `<span class="me">${g.score}</span><span class="vsmini">vs</span><span class="them">${g.opp.score}</span>`;
    } else $("score").textContent = g.score;
    $("streak").textContent = g.streak >= 2 ? `🔥${g.streak}` : "";
  }

  function renderRound() {
    const g = game, { t, pair } = g.rounds[g.q];
    g.locked = false; g.peeked = false;
    $("dots").innerHTML = Array.from({ length: g.n }, (_, i) => {
      const r = g.results[i];
      return `<span class="dot ${r ? (r.ok ? "ok" : "no") : i === g.q ? "cur" : ""}"></span>`;
    }).join("");
    renderScore();
    const k = g.n <= 1 ? 0 : g.q / (g.n - 1);
    const tierColor = `hsl(${140 - k * 150} 85% 58%)`;
    const label = g.spec.mode === "climb" ? TIERS[Math.round(k * (TIERS.length - 1))] : MODES[g.spec.mode].name;
    const tag = { daily: " · Daily", challenge: " · Challenge", live: " · Live", solo: "" }[g.kind];
    $("tier").textContent = `${g.spec.topic === "mix" ? t.emoji + " " + t.name + " · " : ""}Round ${g.q + 1}/${g.n} · ${label}${tag}`;
    $("tier").style.color = tierColor;
    $("question").textContent = t.question;
    fillCard($("cardA"), t, pair[0]);
    fillCard($("cardB"), t, pair[1]);
    $("verdict").innerHTML = ""; $("verdict").className = "verdict";
    $("next").classList.add("hidden");
    $("peek").classList.toggle("hidden", g.kind === "live");
    $("peek").disabled = g.peeks <= 0;
    $("peek").textContent = g.peeks > 0 ? "👀 Peek a decade (1 left)" : "👀 No peeks left";
    renderOpp();
    startTimer();
  }

  function renderOpp() {
    const g = game, el = $("opp");
    if (!g || !g.opp) { el.classList.add("hidden"); return; }
    el.classList.remove("hidden");
    const a = g.opp.answers[g.q];
    const nm = esc(g.opp.name || "Opponent");
    if (!net.conn) el.innerHTML = `<span class="o-dot off"></span>${nm} disconnected. You're playing on.`;
    else if (!a) el.innerHTML = `<span class="o-dot think"></span>${nm} is thinking…`;
    else if (!g.locked) el.innerHTML = `<span class="o-dot in"></span>${nm} locked in! ⏱️`;
    else el.innerHTML = `<span class="o-dot ${a.ok ? "in" : "off"}"></span>${nm} ${a.ok ? `got it <b>+${a.pts}</b>` : "missed it"}`;
  }

  function startTimer() {
    cancelAnimationFrame(timerRAF);
    const bar = $("timerbar"), t0 = performance.now();
    let lastTick = TIME_LIMIT;
    game.t0 = t0;
    const step = (now) => {
      const left = Math.max(0, TIME_LIMIT - (now - t0) / 1000);
      bar.style.transform = `scaleX(${left / TIME_LIMIT})`;
      bar.style.backgroundPosition = `${(left / TIME_LIMIT) * 100}% 0`;
      if (left <= 3 && Math.ceil(left) < lastTick && left > 0) { lastTick = Math.ceil(left); sfx.tick(); }
      if (left > 0 && !game.locked) timerRAF = requestAnimationFrame(step);
    };
    timerRAF = requestAnimationFrame(step);
  }

  function countUp(el, to, from) {
    const dur = 700, t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmtYear(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function answer(side) {
    const g = game;
    if (!g || g.locked) return;
    g.locked = true;
    cancelAnimationFrame(timerRAF);
    const { t, pair } = g.rounds[g.q];
    const olderIdx = pair[0].v < pair[1].v ? 0 : 1;
    const ok = side === olderIdx;
    const elapsed = (performance.now() - g.t0) / 1000;
    const speed = Math.max(0, 1 - elapsed / TIME_LIMIT);

    let pts = 0;
    if (ok) {
      g.streak++; g.bestStreak = Math.max(g.bestStreak, g.streak);
      const mult = g.streak >= 6 ? 2 : g.streak >= 4 ? 1.5 : g.streak >= 2 ? 1.2 : 1;
      pts = Math.round((BASE[g.spec.mode](g.n <= 1 ? 0 : g.q / (g.n - 1)) * (1 + 0.5 * speed) * mult) / (g.peeked ? 2 : 1));
      g.score += pts;
    } else g.streak = 0;
    g.results[g.q] = { ok, pts, t, pair, olderIdx, side };
    if (g.kind === "live") net.send({ type: "ans", q: g.q, side, ok, pts, score: g.score });

    const cards = [$("cardA"), $("cardB")];
    const minYear = Math.min(pair[0].year, pair[1].year);
    cards.forEach((el, i) => {
      el.disabled = true;
      const it = pair[i], older = i === olderIdx;
      el.classList.add("revealed", older ? "older" : "newer");
      el.classList.add(i === side ? (ok ? "right" : "wrong") : "dim");
      const rv = el.querySelector(".reveal");
      rv.innerHTML = `<div class="lbl">${esc(t.verb)}</div><div class="yr">${fmtYear(minYear - 30)}</div>
        ${it.date ? `<div class="dt">${fmtDate(it.date)}</div>` : ""}
        <div class="tag">${older ? "⏳ Came first" : "Later"}</div>`;
      countUp(rv.querySelector(".yr"), it.year, Math.max(minYear - 30, it.year - 40));
    });
    markOppPick();

    const d = Math.abs(pair[0].v - pair[1].v);
    const filmy = FILMY_TOPICS.has(t.id);
    const quip = ok ? pick(filmy ? FILMY.ok : QUIPS.ok, Math.random)
      : d < 2.5 * t.scale && !filmy ? pick(QUIPS.close, Math.random) : pick(filmy ? FILMY.no : QUIPS.no, Math.random);
    $("verdict").className = "verdict show";
    $("verdict").innerHTML = `
      <div class="head ${ok ? "ok" : "no"}">${ok ? "Correct!" : "Nope!"} ${ok ? `<span class="pts">+${pts}</span>` : ""}</div>
      <div class="gap">${esc(gapText(pair[0], pair[1]))}${ok && g.streak >= 2 ? ` · 🔥 ${g.streak} streak` : ""}${ok && speed > 0.6 ? " · ⚡ speedy" : ""}</div>
      <div class="quip">${esc(quip)}</div>`;
    renderScore();
    $("streak").classList.remove("pop"); void $("streak").offsetWidth; $("streak").classList.add("pop");
    document.querySelectorAll(".dot")[g.q].className = "dot " + (ok ? "ok" : "no");

    if (ok) {
      const r = cards[side].getBoundingClientRect();
      confetti(g.streak >= 3 ? 140 : 70, r.left + r.width / 2, r.top + r.height / 3);
      g.streak >= 3 ? sfx.streak() : sfx.ok();
      if (navigator.vibrate) navigator.vibrate(30);
    } else {
      sfx.no();
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    }
    $("peek").classList.add("hidden");
    $("next").classList.remove("hidden");
    updateNextButton();
    renderOpp();
    $("next").focus({ preventScroll: true });
  }

  function markOppPick() {
    const g = game;
    if (!g || !g.opp || !g.locked) return;
    const a = g.opp.answers[g.q];
    if (!a) return;
    const card = [$("cardA"), $("cardB")][a.side];
    if (card.querySelector(".opp-pick")) return;
    const b = document.createElement("div");
    b.className = "opp-pick";
    b.textContent = `${(g.opp.name || "Opponent").slice(0, 12)} ${a.ok ? "✓" : "✗"}`;
    card.querySelector(".poster").appendChild(b);
  }

  function updateNextButton() {
    const g = game, last = g.q === g.n - 1;
    const btn = $("next");
    if (g.kind === "live" && net.conn) {
      const meReady = g.ready >= g.q, themReady = g.opp.ready >= g.q;
      btn.disabled = meReady;
      btn.textContent = meReady ? `Waiting for ${g.opp.name || "opponent"}…` : (last ? "Final results 🏁" : themReady ? `${g.opp.name || "Opponent"} is ready: Next ▶` : "Ready ▶");
    } else {
      btn.disabled = false;
      btn.textContent = last ? "See results 🏁" : "Next ▶";
    }
  }

  function peek() {
    const g = game;
    if (!g || g.locked || g.peeks <= 0) return;
    g.peeks--; g.peeked = true;
    const i = Math.floor(Math.random() * 2);
    const it = g.rounds[g.q].pair[i];
    const badge = document.createElement("div");
    badge.className = "peekbadge";
    badge.textContent = Math.abs(it.year) < 1000 || it.year < 1800 && g.rounds[g.q].t.scale > 2
      ? (it.year < 0 ? `${Math.floor(-it.year / 100) + 1}th century BC` : `${Math.floor(it.year / 100) + 1}th century`)
      : `${Math.floor(it.year / 10) * 10}s`;
    [$("cardA"), $("cardB")][i].querySelector(".poster").appendChild(badge);
    $("peek").disabled = true;
    $("peek").textContent = "👀 Peeked (points halved)";
    sfx.pick();
  }

  function next() {
    const g = game;
    if (!g || !g.locked) return;
    if (g.kind === "live" && net.conn) {
      if (g.ready >= g.q) return;
      g.ready = g.q;
      net.send({ type: "ready", q: g.q });
      updateNextButton();
      maybeAdvanceLive();
      return;
    }
    advance();
  }
  function advance() {
    if (game.q < game.n - 1) { game.q++; renderRound(); }
    else finish();
  }
  function maybeAdvanceLive() {
    const g = game;
    if (g && g.kind === "live" && g.locked && g.ready >= g.q && g.opp.ready >= g.q) advance();
  }

  // ---------- results ----------
  function finish() {
    const g = game;
    cancelAnimationFrame(timerRAF);
    const right = g.results.filter((r) => r.ok).length;
    const rank = RANKS.find(([f]) => right / g.n >= f)[1];
    const meta = topicMeta(g.spec.topic);
    let isBest = false, prev = null;
    if (g.kind === "solo") {
      const bestKey = `best:${g.spec.topic}:${g.spec.mode}`;
      prev = store.get(bestKey, null);
      isBest = !prev || g.score > prev.score;
      if (isBest) store.set(bestKey, { score: g.score, right });
    }
    if (g.kind === "daily") store.set(`daily:${todayKey()}`, { score: g.score, right });

    $("rTopic").textContent = `${meta.emoji} ${meta.name} · ${g.kind === "daily" ? "Daily " + todayKey() : MODES[g.spec.mode].name}`;
    const vs = $("rVs");
    if (g.opp) {
      const os = g.opp.score, oppDone = g.opp.answers.filter(Boolean).length;
      const nm = esc(g.opp.name || "Opponent");
      const verdict = g.score > os ? "🏆 You win!" : g.score < os ? `${nm} wins!` : "🤝 It's a tie!";
      $("rTitle").innerHTML = verdict;
      vs.classList.remove("hidden");
      vs.innerHTML = `<div class="${g.score >= os ? "lead" : ""}"><small>${esc(state.name || "You")}</small><b>${g.score}</b></div>
        <div class="${os >= g.score ? "lead" : ""}"><small>${nm}</small><b>${os}</b>${oppDone < g.n ? "<em>(left early)</em>" : ""}</div>`;
      if (g.score > os) { sfx.fanfare(); setTimeout(() => confetti(200, innerWidth / 2, innerHeight / 3), 200); }
    } else {
      $("rTitle").textContent = rank;
      vs.classList.add("hidden");
    }
    $("rRight").textContent = `${right} / ${g.n} correct · best streak ${g.bestStreak}`;
    $("rGrid").textContent = g.results.map((r) => (r.ok ? "🟩" : "🟥")).join("");
    $("rBest").textContent = g.kind === "solo" ? (isBest && g.score > 0 ? (prev ? "✨ New personal best!" : "✨ First record set!") : prev ? `Best: ${prev.score}` : "") : "";
    $("rScore").textContent = "0";
    setTimeout(() => countUp2($("rScore"), g.score), 50);
    $("rCode").textContent = specToCode(g.spec);
    $("challengeBox").classList.toggle("hidden", g.kind === "live" || g.kind === "daily");
    $("rematch").classList.toggle("hidden", !(g.kind === "live" && net.conn && net.isHost));
    $("again").classList.toggle("hidden", g.kind === "live");
    $("recap").innerHTML = g.results.map((r, i) => {
      const [o, n] = r.olderIdx === 0 ? r.pair : [r.pair[1], r.pair[0]];
      return `<li class="${r.ok ? "" : "no"}"><span class="n">${g.spec.topic === "mix" ? r.t.emoji : i + 1}</span>
        <span class="pair">${esc(o.title)} <b>${fmtYear(o.year)}</b> → ${esc(n.title)} <b>${fmtYear(n.year)}</b></span>
        <span class="res">${r.ok ? "✅" : "❌"}</span></li>`;
    }).join("");
    show("results");
    if (!g.opp && right / g.n >= 0.7) { sfx.fanfare(); setTimeout(() => confetti(180, innerWidth / 2, innerHeight / 3), 200); }
  }
  function countUp2(el, to) {
    const dur = 900, t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  function resultText(withCode) {
    const g = game, meta = topicMeta(g.spec.topic);
    const right = g.results.filter((r) => r.ok).length;
    let s = `Which Came First? ${meta.emoji} ${meta.name} · ${g.kind === "daily" ? "Daily " + todayKey() : MODES[g.spec.mode].name}\n` +
      `${g.results.map((r) => (r.ok ? "🟩" : "🟥")).join("")} ${right}/${g.n} · ${g.score} pts`;
    if (g.opp) s += `\nvs ${g.opp.name || "opponent"}: ${g.opp.score} pts`;
    if (withCode && g.kind !== "daily") s += `\nBeat me! Enter code ${specToCode(g.spec)} under "Play with a friend"`;
    return s;
  }

  // ---------- multiplayer: live (PeerJS / WebRTC) ----------
  const net = {
    peer: null, conn: null, isHost: false, code: null, oppName: "", lib: null,
    send(msg) { try { this.conn && this.conn.open && this.conn.send(msg); } catch {} },
  };
  function loadPeerLib() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (net.lib) return net.lib;
    const srcs = ["https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js", "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"];
    net.lib = srcs.reduce((p, src) => p.catch(() => new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = src; s.onload = () => (window.Peer ? res(window.Peer) : rej()); s.onerror = rej;
      document.head.appendChild(s);
    })), Promise.reject());
    net.lib.catch(() => { net.lib = null; });
    return net.lib;
  }
  function peerOptions() {
    const o = { debug: 0 };
    if (PARAMS.get("peerhost")) { o.host = PARAMS.get("peerhost"); o.port = +PARAMS.get("peerport") || 9000; o.path = PARAMS.get("peerpath") || "/"; o.secure = PARAMS.get("peersecure") === "1"; }
    return o;
  }
  function lobbyStatus(html, cls = "") { $("lobbyStatus").innerHTML = html; $("lobbyStatus").className = "lobby-status " + cls; }
  function leaveLive() {
    try { net.conn && net.conn.close(); } catch {}
    try { net.peer && net.peer.destroy(); } catch {}
    net.peer = net.conn = null; net.isHost = false; net.code = null;
    $("roomBox").classList.add("hidden");
    $("liveStart").classList.add("hidden");
  }
  function saveName() {
    state.name = $("pname").value.trim().slice(0, 16);
    store.set("name", state.name);
    return state.name || "Player";
  }
  async function createRoom(attempt = 0) {
    saveName(); leaveLive();
    lobbyStatus("Opening a room…");
    let Peer;
    try { Peer = await loadPeerLib(); } catch { lobbyStatus("Couldn't load the live-play library. Check your internet, or use a challenge code below.", "err"); return; }
    const code = randCode(5);
    const peer = new Peer("wcf-" + code.toLowerCase(), peerOptions());
    net.peer = peer; net.isHost = true;
    peer.on("open", () => {
      net.code = code;
      $("roomCode").textContent = code;
      $("roomBox").classList.remove("hidden");
      lobbyStatus("Waiting for your friend to join… Share the code!", "wait");
    });
    peer.on("connection", (conn) => {
      if (net.conn && net.conn.open) { conn.on("open", () => { conn.send({ type: "full" }); setTimeout(() => conn.close(), 300); }); return; }
      wireConn(conn);
    });
    peer.on("error", (e) => {
      if (e.type === "unavailable-id" && attempt < 3) return createRoom(attempt + 1);
      lobbyStatus(`Live connection problem (${esc(e.type || "network")}). Try again, or use a challenge code below.`, "err");
    });
  }
  async function joinRoom() {
    const code = $("joinCode").value.trim().toUpperCase();
    if (!/^[A-Z2-9]{5}$/.test(code)) {
      const spec = codeToSpec(code);
      if (spec) return startGame(spec, "challenge");
      lobbyStatus("Room codes are 5 letters, like K7QRT. Challenge codes look like AW7-X9K2Q.", "err");
      return;
    }
    saveName(); leaveLive();
    lobbyStatus("Connecting…");
    let Peer;
    try { Peer = await loadPeerLib(); } catch { lobbyStatus("Couldn't load the live-play library. Check your internet.", "err"); return; }
    const peer = new Peer(undefined, peerOptions());
    net.peer = peer; net.isHost = false;
    peer.on("open", () => {
      const conn = peer.connect("wcf-" + code.toLowerCase(), { reliable: true });
      wireConn(conn);
      setTimeout(() => { if (!net.conn || !net.conn.open) lobbyStatus("No room with that code. Check it with your friend.", "err"); }, 9000);
    });
    peer.on("error", (e) => {
      lobbyStatus(e.type === "peer-unavailable" ? "No room with that code. Check it with your friend." : `Connection problem (${esc(e.type || "network")}).`, "err");
    });
  }
  function wireConn(conn) {
    conn.on("open", () => {
      net.conn = conn;
      conn.send({ type: "hello", name: state.name || "Player", ver: DATA_VERSION });
    });
    conn.on("data", onNet);
    conn.on("close", () => {
      if (net.conn !== conn) return;
      net.conn = null;
      toast(`${net.oppName || "Your friend"} left the match`);
      if (game && game.kind === "live") {
        renderOpp(); updateNextButton();
        if ($("results").classList.contains("active")) $("rematch").classList.add("hidden");
      } else lobbyStatus("Your friend disconnected.", "err");
      $("liveStart").classList.add("hidden");
    });
  }
  function onNet(m) {
    if (!m || typeof m !== "object") return;
    if (m.type === "full") { lobbyStatus("That room already has two players.", "err"); return; }
    if (m.type === "hello") {
      net.oppName = String(m.name || "Friend").slice(0, 16);
      sfx.join();
      if (m.ver !== DATA_VERSION) toast("Heads up: you're on different game versions, so questions may differ.");
      if (net.isHost) {
        lobbyStatus(`🎉 <b>${esc(net.oppName)}</b> joined! Pick a topic and mode above, then start.`, "ok");
        $("liveStart").classList.remove("hidden");
      } else lobbyStatus(`Connected to <b>${esc(net.oppName)}</b>'s room. Waiting for them to start…`, "ok");
      return;
    }
    if (m.type === "start" && !net.isHost) {
      const spec = m.spec;
      if (!spec || !allTopicIds.includes(spec.topic) || !MODES[spec.mode]) return;
      startGame({ topic: spec.topic, mode: spec.mode, rounds: Math.min(20, Math.max(3, +spec.rounds || 7)), seed: String(spec.seed).slice(0, 12) }, "live");
      return;
    }
    const g = game;
    if (!g || g.kind !== "live") return;
    if (m.type === "ans" && Number.isInteger(m.q) && m.q >= 0 && m.q < g.n) {
      g.opp.answers[m.q] = { side: m.side ? 1 : 0, ok: !!m.ok, pts: +m.pts || 0 };
      g.opp.score = +m.score || 0;
      if (m.q === g.q) { renderOpp(); markOppPick(); }
      renderScore();
    } else if (m.type === "ready" && Number.isInteger(m.q)) {
      g.opp.ready = Math.max(g.opp.ready, m.q);
      if (g.locked && m.q === g.q) updateNextButton();
      maybeAdvanceLive();
    }
  }
  function hostStart() {
    if (!net.isHost || !net.conn) return;
    const spec = { topic: state.topicId, mode: state.mode, rounds: +$("liveRounds").value || 7, seed: randCode(6) };
    net.send({ type: "start", spec });
    startGame(spec, "live");
  }

  // ---------- multiplayer: challenge codes ----------
  function makeChallenge() {
    const spec = { topic: state.topicId, mode: state.mode, rounds: 7, seed: randCode(6) };
    const code = specToCode(spec);
    $("chCode").textContent = code;
    $("chBox").classList.remove("hidden");
    $("chBox").dataset.code = code;
  }

  function openVersus() {
    $("pname").value = state.name;
    $("vsTopicSel").innerHTML = allTopicIds.map((id) => `<option value="${id}" ${id === state.topicId ? "selected" : ""}>${topicMeta(id).emoji} ${esc(topicMeta(id).name)}</option>`).join("");
    $("vsModeSel").innerHTML = Object.entries(MODES).map(([k, m]) => `<option value="${k}" ${k === state.mode ? "selected" : ""}>${m.name}</option>`).join("");
    if (!net.conn) lobbyStatus("");
    show("versus");
  }

  // ---------- wiring ----------
  const soloSpec = () => ({ topic: state.topicId, mode: state.mode, rounds: 7, seed: randCode(6) });
  $("play").onclick = () => startGame(soloSpec(), "solo");
  $("daily").onclick = () => startGame({ topic: "mix", mode: "climb", rounds: 10, seed: "D" + todayKey().replace(/-/g, "") }, "daily");
  $("friends").onclick = openVersus;
  $("cardA").onclick = () => answer(0);
  $("cardB").onclick = () => answer(1);
  $("next").onclick = next;
  $("peek").onclick = peek;
  $("quit").onclick = () => {
    cancelAnimationFrame(timerRAF);
    const wasLive = game && game.kind === "live";
    game = null;
    if (wasLive) { leaveLive(); openVersus(); } else { renderHome(); show("home"); }
  };
  $("again").onclick = () => startGame(game && game.kind === "solo" ? soloSpec() : { ...game.spec, seed: randCode(6) }, "solo");
  $("menu").onclick = () => { if (game && game.kind === "live") leaveLive(); renderHome(); show("home"); };
  $("share").onclick = () => shareText(resultText(true));
  $("rCodeCopy").onclick = () => shareText(resultText(true));
  $("rematch").onclick = () => { $("rematch").classList.add("hidden"); hostStart(); };
  $("vsBack").onclick = () => { leaveLive(); renderHome(); show("home"); };
  $("vsTopicSel").onchange = (e) => { state.topicId = e.target.value; store.set("topic", state.topicId); $("chBox").classList.add("hidden"); };
  $("vsModeSel").onchange = (e) => { state.mode = e.target.value; store.set("mode", state.mode); $("chBox").classList.add("hidden"); };
  $("create").onclick = () => createRoom();
  $("join").onclick = joinRoom;
  $("joinCode").addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoom(); });
  $("roomShare").onclick = () => shareText(`Play "Which Came First?" with me! Open the game → Play with a friend → Join, and enter room code: ${net.code}`);
  $("liveGo").onclick = hostStart;
  $("chMake").onclick = makeChallenge;
  $("chPlay").onclick = () => { const s = codeToSpec($("chBox").dataset.code || ""); if (s) startGame(s, "challenge"); };
  $("chShare").onclick = () => shareText(`Can you beat me at "Which Came First?" Open the game → Play with a friend → enter code ${$("chBox").dataset.code}`);
  $("mute").onclick = () => { store.set("mute", !store.get("mute", false)); $("mute").textContent = store.get("mute", false) ? "🔇" : "🔊"; };
  $("mute").textContent = store.get("mute", false) ? "🔇" : "🔊";
  document.addEventListener("keydown", (e) => {
    if (!$("game").classList.contains("active") || e.target.tagName === "INPUT") return;
    if (e.key === "ArrowLeft" || e.key === "1") answer(0);
    else if (e.key === "ArrowRight" || e.key === "2") answer(1);
    else if ((e.key === "Enter" || e.key === " ") && game && game.locked) { e.preventDefault(); next(); }
    else if (e.key === "p") peek();
  });

  // Test hook for the console / automated checks.
  window.WCF = { topics, MODES, buildRounds, specToCode, codeToSpec, net, commonsUrl, commonsOriginal, articleImage, get game() { return game; } };

  renderHome();
})();
