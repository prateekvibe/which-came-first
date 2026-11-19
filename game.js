(() => {
  "use strict";

  const ROUNDS = 7;
  const TIME_LIMIT = 15; // seconds for the speed bonus
  const $ = (id) => document.getElementById(id);

  // Target gap between the two items (in years, multiplied by the topic's scale) per round.
  const MODES = {
    climb:  { name: "Time Warp", desc: "Easy → brutal", base: (q) => 100 + q * 25,
              gaps: [[35, 99], [22, 50], [14, 30], [8, 18], [4, 10], [2, 6], [0, 3]] },
    easy:   { name: "Easy", desc: "Decades apart", base: () => 100,
              gaps: [[30, 99], [25, 80], [20, 70], [18, 60], [15, 50], [12, 40], [10, 35]] },
    medium: { name: "Medium", desc: "Years apart", base: () => 150,
              gaps: [[15, 40], [12, 30], [10, 25], [8, 20], [6, 15], [5, 12], [4, 10]] },
    hard:   { name: "Hard", desc: "Neck and neck", base: () => 200,
              gaps: [[3, 8], [2, 6], [2, 5], [1, 4], [1, 3], [0, 2], [0, 1.5]] },
  };
  const TIERS = ["Warm-up", "Easy peasy", "Hmm…", "Getting tricky", "Spicy 🌶️", "Very spicy 🌶️🌶️", "Final boss 💀"];
  const RANKS = [
    [7, "Time Lord 🕰️"], [6, "Chrono Champ 🏅"], [5, "Nostalgia Ninja 🥷"],
    [3, "History Buff 📚"], [1, "Time Tourist 🧳"], [0, "Lost in Time 🌀"],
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

  // ---------- data prep ----------
  const YEAR_MS = 365.2425 * 864e5;
  const topics = window.WCF_TOPICS.map((t) => ({
    ...t,
    items: t.items.map(([title, when, wiki, sub], i) => {
      const isDate = typeof when === "string";
      const year = isDate ? +when.slice(0, 4) : when;
      const v = isDate ? 1970 + Date.parse(when + "T12:00:00Z") / YEAR_MS : year + 0.5;
      return { id: t.id + ":" + i, title, year, date: isDate ? when : null, wiki: wiki || null, sub: sub || null, v };
    }),
  }));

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
  const todayKey = () => new Date().toISOString().slice(0, 10);

  // ---------- images from Wikipedia ----------
  const API = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&redirects=1";
  const IMG_PARAMS = "&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=500&pilicense=any&ppprop=disambiguation";
  const imgCache = new Map();

  function candidates(topic, item) {
    if (item.wiki) return [item.wiki];
    if (topic.kind === "film") return [`${item.title} (${item.year} film)`, `${item.title} (film)`, item.title];
    return [item.title];
  }

  async function resolveImage(topic, item) {
    const key = "img:" + item.id + ":" + (item.wiki || item.title);
    if (imgCache.has(key)) return imgCache.get(key);
    const cached = store.get(key, undefined);
    if (cached !== undefined) { const p = Promise.resolve(cached); imgCache.set(key, p); return p; }

    const p = (async () => {
      try {
        const cands = candidates(topic, item);
        const r = await fetch(API + IMG_PARAMS + "&titles=" + encodeURIComponent(cands.join("|")));
        const j = await r.json();
        const q = j.query || {};
        const follow = (t) => {
          for (const n of q.normalized || []) if (n.from === t) t = n.to;
          for (const n of q.redirects || []) if (n.from === t) t = n.to;
          return t;
        };
        const pages = new Map((q.pages || []).map((pg) => [pg.title, pg]));
        for (const c of cands) {
          const pg = pages.get(follow(c));
          if (pg && !pg.missing && !(pg.pageprops && "disambiguation" in pg.pageprops)) {
            const src = (pg.thumbnail && pg.thumbnail.source) || null;
            if (src || item.wiki) { store.set(key, src); return src; }
            break;
          }
        }
        // Fallback: full-text search.
        const term = topic.kind === "film" ? `${item.title} ${item.year} film` : item.title;
        const s = await fetch(API + IMG_PARAMS + "&generator=search&gsrlimit=1&gsrsearch=" + encodeURIComponent(term));
        const sj = await s.json();
        const pg = ((sj.query && sj.query.pages) || [])[0];
        const src = (pg && pg.thumbnail && pg.thumbnail.source) || null;
        store.set(key, src);
        return src;
      } catch {
        return null; // offline / blocked: show the title card, don't cache
      }
    })();
    imgCache.set(key, p);
    return p;
  }

  // ---------- state ----------
  let state = {
    topicId: store.get("topic", "bollywood"),
    mode: store.get("mode", "climb"),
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
  const topic = () => topics.find((t) => t.id === state.topicId) || topics[0];
  const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];
  const fmtDate = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    scrollTo({ top: 0 });
  }
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function gapText(a, b) {
    const d = Math.abs(a.v - b.v);
    if (a.date && b.date && d < 1) {
      const days = Math.round(d * 365.2425);
      return days <= 1 ? "Born a day apart!" : `Just ${days} days apart!`;
    }
    if (!a.date && !b.date) {
      const y = Math.abs(a.year - b.year);
      return `${y} year${y === 1 ? "" : "s"} apart`;
    }
    const y = Math.round(d);
    return y === 0 ? "Less than a year apart" : `${y} year${y === 1 ? "" : "s"} apart`;
  }

  // ---------- pair selection ----------
  function makePair(t, q, used, rnd) {
    const [lo0, hi0] = MODES[game.mode].gaps[q];
    let lo = lo0 * t.scale, hi = hi0 * t.scale;
    const pool = t.items.filter((it) => !used.has(it.id));
    const valid = (a, b) => {
      if (a.title === b.title) return false; // two films called "Devdas" side by side would be confusing
      if (!a.date || !b.date) { if (a.year === b.year) return false; }
      else if (a.date === b.date) return false;
      const g = Math.abs(a.v - b.v);
      return g >= lo && g <= hi;
    };
    for (let widen = 0; widen < 12; widen++) {
      for (let tries = 0; tries < 60; tries++) {
        const a = pick(pool, rnd);
        const opts = pool.filter((b) => b !== a && valid(a, b));
        if (opts.length) {
          const b = pick(opts, rnd);
          return rnd() < 0.5 ? [a, b] : [b, a];
        }
      }
      lo *= 0.7; hi = hi * 1.35 + 1;
    }
    const a = pick(pool, rnd); // last resort
    const b = pick(pool.filter((x) => x.year !== a.year), rnd);
    return [a, b];
  }

  // ---------- home ----------
  function renderHome() {
    $("topics").innerHTML = topics.map((t) => `
      <button class="topic ${t.id === state.topicId ? "sel" : ""}" data-topic="${t.id}">
        <div class="em">${t.emoji}</div><div class="nm">${esc(t.name)}</div>
        <div class="tg">${esc(t.tagline)} · ${t.items.length}</div>
      </button>`).join("");
    $("modes").innerHTML = Object.entries(MODES).map(([k, m]) => `
      <button class="mode ${k === state.mode ? "sel" : ""}" data-mode="${k}"><b>${m.name}</b><small>${m.desc}</small></button>`).join("");
    const best = store.get(`best:${state.topicId}:${state.mode}`, null);
    const daily = store.get(`daily:${state.topicId}:${todayKey()}`, null);
    $("best").textContent = [
      best ? `🏆 Best ${topic().name} · ${MODES[state.mode].name}: ${best.score} pts (${best.right}/7)` : "",
      daily ? `📅 Today's daily: ${daily.score} pts` : "",
    ].filter(Boolean).join("   ");
    $("daily").textContent = daily ? "📅 Daily done ✓" : "📅 Daily Challenge";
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
  function startGame(daily = false) {
    const t = topic();
    const seed = daily ? hash(t.id + todayKey()) : (Math.random() * 2 ** 32) >>> 0;
    const rnd = mulberry32(seed);
    game = { t, mode: daily ? "climb" : state.mode, daily, rnd, q: 0, score: 0, streak: 0, bestStreak: 0,
      peeks: 1, results: [], pairs: [], locked: false };
    const used = new Set();
    for (let q = 0; q < ROUNDS; q++) {
      const pair = makePair(t, q, used, rnd);
      pair.forEach((it) => used.add(it.id));
      game.pairs.push(pair);
    }
    // warm up all posters in the background
    game.pairs.flat().forEach((it) => resolveImage(t, it).then((src) => { if (src) new Image().src = src; }));
    show("game");
    renderRound();
  }

  function fallbackHTML(t, item) {
    const h = hash(item.title);
    const c1 = `hsl(${h % 360} 70% 38%)`, c2 = `hsl(${(h >> 8) % 360} 75% 22%)`;
    return `<div class="fallback" style="background:linear-gradient(150deg,${c1},${c2})">
      <div><span class="big-em">${t.emoji}</span>${esc(item.title)}</div></div>`;
  }

  function fillCard(el, item) {
    const t = game.t;
    el.className = "card " + t.kind;
    el.disabled = false;
    el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    el.innerHTML = `
      <div class="poster shimmer">${fallbackHTML(t, item)}<img alt="" draggable="false" /><div class="reveal"></div></div>
      <div class="meta"><div class="t">${esc(item.title)}</div>${item.sub && item.sub !== "baptised" ? `<div class="s">${esc(item.sub)}</div>` : ""}</div>`;
    const img = el.querySelector("img"), poster = el.querySelector(".poster");
    img.alt = item.title;
    img.onload = () => { img.classList.add("on"); poster.classList.remove("shimmer"); };
    img.onerror = () => { img.remove(); poster.classList.remove("shimmer"); };
    resolveImage(t, item).then((src) => {
      if (el.dataset.item !== item.id) return;
      if (src) img.src = src; else { img.remove(); poster.classList.remove("shimmer"); }
    });
    el.dataset.item = item.id;
  }

  function renderRound() {
    const g = game, [a, b] = g.pairs[g.q];
    g.locked = false; g.peeked = false;
    $("dots").innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
      const r = g.results[i];
      return `<span class="dot ${r ? (r.ok ? "ok" : "no") : i === g.q ? "cur" : ""}"></span>`;
    }).join("");
    $("score").textContent = g.score;
    $("streak").textContent = g.streak >= 2 ? `🔥${g.streak}` : "";
    const tierColor = ["#2fe08a", "#7be05a", "#c8e03d", "#ffc53d", "#ff8a3d", "#ff5a3d", "#ff3d8b"][g.q];
    $("tier").textContent = `Round ${g.q + 1}/7 · ${g.mode === "climb" ? TIERS[g.q] : MODES[g.mode].name}${g.daily ? " · Daily" : ""}`;
    $("tier").style.color = tierColor;
    $("question").textContent = g.t.question;
    fillCard($("cardA"), a);
    fillCard($("cardB"), b);
    $("verdict").innerHTML = ""; $("verdict").className = "verdict";
    $("next").classList.add("hidden");
    $("peek").classList.remove("hidden");
    $("peek").disabled = g.peeks <= 0;
    $("peek").textContent = g.peeks > 0 ? "👀 Peek a decade (1 left)" : "👀 No peeks left";
    startTimer();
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
      el.textContent = Math.round(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function answer(side) {
    const g = game;
    if (!g || g.locked) return;
    g.locked = true;
    cancelAnimationFrame(timerRAF);
    const pair = g.pairs[g.q];
    const olderIdx = pair[0].v < pair[1].v ? 0 : 1;
    const ok = side === olderIdx;
    const elapsed = (performance.now() - g.t0) / 1000;
    const speed = Math.max(0, 1 - elapsed / TIME_LIMIT);

    let pts = 0;
    if (ok) {
      g.streak++; g.bestStreak = Math.max(g.bestStreak, g.streak);
      const mult = g.streak >= 6 ? 2 : g.streak >= 4 ? 1.5 : g.streak >= 2 ? 1.2 : 1;
      pts = Math.round((MODES[g.mode].base(g.q) * (1 + 0.5 * speed) * mult) / (g.peeked ? 2 : 1));
      g.score += pts;
    } else {
      g.streak = 0;
    }
    g.results[g.q] = { ok, pts, pair, olderIdx };

    // reveal both cards
    const cards = [$("cardA"), $("cardB")];
    const minYear = Math.min(pair[0].year, pair[1].year);
    cards.forEach((el, i) => {
      el.disabled = true;
      const it = pair[i];
      const older = i === olderIdx;
      el.classList.add("revealed", older ? "older" : "newer");
      if (i === side) el.classList.add(ok ? "right" : "wrong");
      else el.classList.add("dim");
      const rv = el.querySelector(".reveal");
      rv.innerHTML = `<div class="lbl">${esc(g.t.verb)}</div><div class="yr">${minYear - 30}</div>
        ${it.date ? `<div class="dt">${fmtDate(it.date)}${it.sub === "baptised" ? " (baptised)" : ""}</div>` : ""}
        <div class="tag">${older ? "⏳ Came first" : "Later"}</div>`;
      countUp(rv.querySelector(".yr"), it.year, Math.max(minYear - 30, it.year - 40));
    });

    const d = Math.abs(pair[0].v - pair[1].v);
    const filmy = g.t.id === "bollywood";
    const quip = ok ? pick(filmy ? FILMY.ok : QUIPS.ok) : (d < 2.5 * g.t.scale && !filmy ? pick(QUIPS.close) : pick(filmy ? FILMY.no : QUIPS.no));
    $("verdict").className = "verdict show";
    $("verdict").innerHTML = `
      <div class="head ${ok ? "ok" : "no"}">${ok ? "Correct!" : "Nope!"} ${ok ? `<span class="pts">+${pts}</span>` : ""}</div>
      <div class="gap">${esc(gapText(pair[0], pair[1]))}${ok && g.streak >= 2 ? ` · 🔥 ${g.streak} streak` : ""}${ok && speed > 0.6 ? " · ⚡ speedy" : ""}</div>
      <div class="quip">${esc(quip)}</div>`;
    $("score").textContent = g.score;
    $("streak").textContent = g.streak >= 2 ? `🔥${g.streak}` : "";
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
    $("next").textContent = g.q === ROUNDS - 1 ? "See results 🏁" : "Next ▶";
    $("next").focus({ preventScroll: true });
  }

  function peek() {
    const g = game;
    if (!g || g.locked || g.peeks <= 0) return;
    g.peeks--; g.peeked = true;
    const i = Math.floor(Math.random() * 2);
    const it = g.pairs[g.q][i];
    const el = [$("cardA"), $("cardB")][i].querySelector(".poster");
    const badge = document.createElement("div");
    badge.className = "peekbadge";
    badge.textContent = g.t.scale > 2 && it.year < 1900 ? `${Math.floor(it.year / 100) + 1}th century` : `${Math.floor(it.year / 10) * 10}s`;
    el.appendChild(badge);
    $("peek").disabled = true;
    $("peek").textContent = "👀 Peeked (points halved)";
    sfx.pick();
  }

  function next() {
    if (!game || !game.locked) return;
    if (game.q < ROUNDS - 1) { game.q++; renderRound(); }
    else finish();
  }

  // ---------- results ----------
  function finish() {
    const g = game;
    const right = g.results.filter((r) => r.ok).length;
    const rank = RANKS.find(([n]) => right >= n)[1];
    const bestKey = `best:${g.t.id}:${g.mode}`;
    const prev = store.get(bestKey, null);
    const isBest = !prev || g.score > prev.score;
    if (isBest) store.set(bestKey, { score: g.score, right });
    if (g.daily) store.set(`daily:${g.t.id}:${todayKey()}`, { score: g.score, right });

    $("rTopic").textContent = `${g.t.emoji} ${g.t.name} · ${g.daily ? "Daily " + todayKey() : MODES[g.mode].name}`;
    $("rTitle").textContent = rank;
    $("rRight").textContent = `${right} / 7 correct · best streak ${g.bestStreak}`;
    $("rGrid").textContent = g.results.map((r) => (r.ok ? "🟩" : "🟥")).join("");
    $("rBest").textContent = isBest && g.score > 0 ? (prev ? "✨ New personal best!" : "✨ First record set!") : prev ? `Best: ${prev.score}` : "";
    countUp($("rScore"), g.score, 0);
    $("recap").innerHTML = g.results.map((r, i) => {
      const [o, n] = r.olderIdx === 0 ? r.pair : [r.pair[1], r.pair[0]];
      return `<li class="${r.ok ? "" : "no"}"><span class="n">${i + 1}</span>
        <span class="pair">${esc(o.title)} <b>${o.year}</b> → ${esc(n.title)} <b>${n.year}</b></span>
        <span class="res">${r.ok ? "✅" : "❌"}</span></li>`;
    }).join("");
    show("results");
    if (right >= 5) { sfx.fanfare(); setTimeout(() => confetti(180, innerWidth / 2, innerHeight / 3), 200); }
  }

  async function share() {
    const g = game; if (!g) return;
    const right = g.results.filter((r) => r.ok).length;
    const text = `Which Came First? ${g.t.emoji} ${g.t.name} · ${g.daily ? "Daily " + todayKey() : MODES[g.mode].name}\n` +
      `${g.results.map((r) => (r.ok ? "🟩" : "🟥")).join("")} ${right}/7 · ${g.score} pts\n` +
      `${RANKS.find(([n]) => right >= n)[1]}` + (location.protocol.startsWith("http") ? `\n${location.href.split("#")[0]}` : "");
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text); toast("Copied to clipboard!");
    } catch { toast("Couldn't share — screenshot it! 📸"); }
  }

  // ---------- wiring ----------
  $("play").onclick = () => startGame(false);
  $("daily").onclick = () => startGame(true);
  $("cardA").onclick = () => answer(0);
  $("cardB").onclick = () => answer(1);
  $("next").onclick = next;
  $("peek").onclick = peek;
  $("quit").onclick = () => { cancelAnimationFrame(timerRAF); game = null; renderHome(); show("home"); };
  $("again").onclick = () => startGame(false);
  $("menu").onclick = () => { renderHome(); show("home"); };
  $("share").onclick = share;
  document.addEventListener("keydown", (e) => {
    if (!$("game").classList.contains("active")) return;
    if (e.key === "ArrowLeft" || e.key === "1") answer(0);
    else if (e.key === "ArrowRight" || e.key === "2") answer(1);
    else if ((e.key === "Enter" || e.key === " ") && game && game.locked) { e.preventDefault(); next(); }
    else if (e.key === "p") peek();
  });

  // Debug/test hook: window.WCF exposes data for console tinkering.
  window.WCF = { topics, MODES, makePairs: (tid, mode) => {
    state.topicId = tid; state.mode = mode; startGame(false); return game.pairs;
  } };

  renderHome();
})();
