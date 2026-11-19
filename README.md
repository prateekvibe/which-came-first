# Which Came First? 🎬⏳

A timeline guessing game. Two cards, one question: **which came first?** Seven rounds per game, then a score card.

**Play:** open `index.html` in any browser. There's no build step and no server needed. Posters and photos load live from Wikipedia.

## Topics (≈450 items)
| Topic | Question | Items |
|---|---|---|
| 🎬 Bollywood | Which movie released first? | 212 films, 1943 → 2025 |
| 🍿 Hollywood | Which movie released first? | 181 films, 1927 → 2025 |
| 🎂 Who Was Born First? | Actors, cricketers, scientists, legends (full birth dates, so even SRK vs Salman works) | 128 people |
| 🔭 Science & Discoveries | Relativity vs the Higgs boson… | 60 |
| 💡 Inventions & Tech | Printing press → ChatGPT | 71 |

## Modes
- **Time Warp** (default): starts with obvious picks (decades apart) and squeezes the gap every round, down to 0–3 years in round 7.
- **Easy / Medium / Hard**: fixed difficulty. Hard keeps almost every pair within a few years.
- **📅 Daily Challenge**: same 7 pairs for everyone that day (seeded by date + topic). Good for comparing with friends.

Gaps scale per topic (science spans 500 years, Bollywood 80), so "hard" feels hard everywhere.

## Scoring & fun bits
- Base points grow each round in Time Warp. A **speed bonus** of up to +50% (15 s timer) and a **streak multiplier** (×1.2 → ×1.5 → ×2) sit on top.
- **👀 Peek**: once per game, reveals the decade of one card for half points.
- Year count-up reveal, confetti, streak 🔥, sounds, haptics on phones, Bollywood dialogue quips.
- End screen: rank title (Lost in Time → Time Lord), a 🟩🟥 grid to share, a recap of all 7 pairs with years, and your personal best per topic × mode.
- Keyboard: ← / → (or 1 / 2) to pick, Enter for next, P to peek.

## Adding a topic
Push a new object onto `WCF_TOPICS` in `data.js`:
```js
{ id: "cricket", name: "Cricket Moments", emoji: "🏏", tagline: "...",
  question: "Which happened first?", verb: "Happened", kind: "thing", scale: 1,
  items: [["India win the World Cup", 1983, "1983 Cricket World Cup", "Kapil's Devils"], ...] }
```
`kind: "film"` auto-finds posters (tries `Title (YEAR film)` → `Title (film)` → `Title`, then a Wikipedia search). For anything else, give the exact Wikipedia article as the 3rd field when the title alone is ambiguous. Use an ISO date (`"1965-11-02"`) instead of a year when ties within a year matter.

Ideas for next topics: cricket & sports moments, songs and albums, Indian history events, companies and brands founded, TV shows, video games, wars and treaties, monuments built, and "which is older: the brand or the person".
